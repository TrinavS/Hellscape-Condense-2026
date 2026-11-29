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


class PlannedStop(EmbeddedDocument):
    sequence = IntField(required=True, min_value=0)  # position in the vehicle's full route
    type = StringField(required=True, choices=STOP_TYPES)
    lat = FloatField(required=True)
    lon = FloatField(required=True)
    cumulative_km = FloatField(required=True, min_value=0)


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
                pickup=GeoPoint(lat=req.pickup_lat, lon=req.pickup_lon),
                drop=GeoPoint(lat=req.drop_lat, lon=req.drop_lon),
                stops=stops,
                route_total_km=route["total_km"],
                reserved=result["reserved"],
            ))
        return trips

    def start(self):
        self._transition("DRAFT", "ONGOING")
        self.started_at = _now()
        self.save()

    def _vehicle_uuid(self) -> uuid.UUID:
        return uuid.UUID(str(self.vehicle_id))

    def complete(self):
        self._transition("ONGOING", "COMPLETED")
        self.completed_at = _now()
        self.save()
        if self.reserved:
            release_vehicle(self._vehicle_uuid(), float(self.weight))
        if self.driver_id:
            release_driver_if_idle(self.driver_id)

    def _transition(self, expected: str, new: str):
        if self.status != expected:
            raise ValidationError(
                f"trip is {self.status}; cannot move to {new} (expected {expected})"
            )
        self.status = new
