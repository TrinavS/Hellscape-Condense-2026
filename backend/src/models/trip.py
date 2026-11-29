import datetime as dt
import uuid
from typing import Optional
from mongoengine import (
    BooleanField,
    DateTimeField,
    Document,
    EmbeddedDocument,
    EmbeddedDocumentField,
    EmbeddedDocumentListField,
    FloatField,
    IntField,
    ListField,
    StringField,
    UUIDField,
    ValidationError,
)

from ..services.fleet_engine_service import (
    DispatchRequest,
    release_driver_if_idle,
    release_vehicle,
)

TRIP_STATUS = ("DRAFT", "ONGOING", "COMPLETED")
PRIORITIES = ("LOW", "MEDIUM", "HIGH", "URGENT")
STOP_TYPES = ("PICKUP", "DROPOFF")


def _now():
    return dt.datetime.now(dt.timezone.utc)


class GeoPoint(EmbeddedDocument):
    lat = FloatField(required=True, min_value=-90, max_value=90)
    lon = FloatField(required=True, min_value=-180, max_value=180)
    label = StringField()


class PlannedStop(EmbeddedDocument):
    sequence = IntField(required=True, min_value=0)  # position in the vehicle's full route
    type = StringField(required=True, choices=STOP_TYPES)
    lat = FloatField(required=True)
    lon = FloatField(required=True)
    cumulative_km = FloatField(required=True, min_value=0)
    label = StringField()


class Trip(Document):
    meta = {
        "collection": "trip",
        "indexes": ["status", "vehicle_id", "request_id", "-created_at"],
    }

    trip_id: uuid.UUID = UUIDField(primary_key=True, default=uuid.uuid4)
    request_id: str = StringField(required=True, max_length=100)
    vehicle_id: str = StringField(required=True)
    driver_id: Optional[str] = StringField()
    status: str = StringField(required=True, choices=TRIP_STATUS, default="DRAFT")
    priority: str = StringField(required=True, choices=PRIORITIES, default="MEDIUM")

    weight: float = FloatField(required=True, min_value=0)
    pickup: GeoPoint = EmbeddedDocumentField(GeoPoint, required=True)
    drop: GeoPoint = EmbeddedDocumentField(GeoPoint, required=True)
    stops: list[PlannedStop] = EmbeddedDocumentListField(PlannedStop)
    route_total_km: float = FloatField(min_value=0, default=0.0)
    route_geometry = ListField(ListField(FloatField()), default=list)
    route_duration_s = FloatField(min_value=0)
    eta_at: Optional[dt.datetime] = DateTimeField()
    route_source = StringField()
    reserved: bool = BooleanField(default=False)

    historical_mileage_km: float = FloatField(min_value=0, default=0.0)
    fuel_used_l: float = FloatField(min_value=0, default=0.0)
    deadhead_fuel_l: float = FloatField(min_value=0, default=0.0)

    created_at: dt.datetime = DateTimeField(default=_now)
    started_at: Optional[dt.datetime] = DateTimeField()
    completed_at: Optional[dt.datetime] = DateTimeField()

    @classmethod
    def from_result(cls, result: dict, requests: list[DispatchRequest]) -> list["Trip"]:
        """
        Build unsaved trips from FleetService.assign() output.
        `requests` is the list returned by fleet.parse_requests(payload).
        One trip is created per assigned request.
        """
        by_request = {r.request_id: r for r in requests}
        routes = {r["vehicle_id"]: r for r in result["routes"]}

        trips = []
        for a in result["assignments"]:
            req = by_request[a["request_id"]]
            route = routes[a["vehicle_id"]]
            stops = [
                PlannedStop(
                    sequence=idx,
                    type=s["type"],
                    lat=s["lat"],
                    lon=s["lon"],
                    cumulative_km=s["cumulative_km"],
                    label=s.get("label"),
                )
                for idx, s in enumerate(route["stops"])
                if s["request_id"] == req.request_id
            ]
            trips.append(cls(
                request_id=req.request_id,
                vehicle_id=a["vehicle_id"],
                driver_id=a["driver_id"],
                priority=req.priority,
                weight=req.weight,
                pickup=GeoPoint(lat=req.pickup_lat, lon=req.pickup_lon, label=route.get("labels", {}).get(f"{req.pickup_lat:.6f},{req.pickup_lon:.6f}")),
                drop=GeoPoint(lat=req.drop_lat, lon=req.drop_lon, label=route.get("labels", {}).get(f"{req.drop_lat:.6f},{req.drop_lon:.6f}")),
                stops=stops,
                route_total_km=route.get("distance_m", route["total_km"] * 1000) / 1000,
                route_geometry=route.get("geometry", []),
                route_duration_s=route.get("duration_s"),
                eta_at=(_now() + dt.timedelta(seconds=route["duration_s"])) if route.get("duration_s") is not None else None,
                route_source=route.get("source"),
                reserved=result["reserved"],
            ))
        return trips

    def start(self):
        self._transition("DRAFT", "ONGOING")
        self.started_at = _now()
        self.save()
        if self.driver_id:
            from ..services.fatigue_service import FatigueStateError, start_driving
            try:
                start_driving(self.driver_id, self.started_at)
            except FatigueStateError:
                # A malformed or deleted driver must not prevent a trip transition.
                pass
        from .vehicle import Vehicle
        vehicle = Vehicle.objects(vehicle_id=self._vehicle_uuid()).first()
        if vehicle:
            vehicle.status = "ON_DELIVERY"
            vehicle.save()
        from .dispatch_request import DispatchRequest
        DispatchRequest.objects(request_id=self.request_id).update_one(
            set__status="ACTIVE", set__updated_at=_now()
        )

    def _vehicle_uuid(self) -> uuid.UUID:
        return uuid.UUID(str(self.vehicle_id))

    def complete(self):
        self._transition("ONGOING", "COMPLETED")
        self.completed_at = _now()
        self.save()
        if self.reserved:
            release_vehicle(self._vehicle_uuid(), float(self.weight))
        from .vehicle import Vehicle
        from .dispatch_request import DispatchRequest
        vehicle = Vehicle.objects(vehicle_id=self._vehicle_uuid()).first()
        remaining = Trip.objects(vehicle_id=self.vehicle_id, status__in=("DRAFT", "ONGOING")).count()
        if vehicle and not remaining and vehicle.status != "MAINTENANCE":
            vehicle.status = "AVAILABLE"
            vehicle.save()
            from ..services.dispatch_service import enqueue_dispatch
            enqueue_dispatch()
        DispatchRequest.objects(request_id=self.request_id).update_one(
            set__status="COMPLETED", set__updated_at=_now()
        )
        if self.driver_id:
            release_driver_if_idle(self.driver_id)
            from ..services.fatigue_service import FatigueStateError, stop_driving_if_idle
            try:
                stop_driving_if_idle(self.driver_id, self.completed_at)
            except FatigueStateError:
                pass
        from ..services.dispatch_service import enqueue_dispatch
        enqueue_dispatch()

    def _transition(self, expected: str, new: str):
        if self.status != expected:
            raise ValidationError(
                f"trip is {self.status}; cannot move to {new} (expected {expected})"
            )
        self.status = new
