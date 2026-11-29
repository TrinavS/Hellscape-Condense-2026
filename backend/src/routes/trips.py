import logging
import uuid 
import copy
from flask import Blueprint, jsonify, request
from pymongo.errors import PyMongoError

from ..utils.permissions import role_required

from ..services import fleet_engine_service as fleet
from ..models.trip import Trip
from ..services.fleet_engine_service import release_driver_if_idle, release_vehicle
from ..services.ors_service import directions as ors_directions, geocode_place, reverse_geocode, ORSError
from ..models.dispatch_request import DispatchRequest
from ..services.dispatch_service import enqueue_dispatch

log = logging.getLogger(__name__)

trips_bp = Blueprint("trips", __name__, url_prefix="/api/trip")


def _fail(message: str, code: int, **extra):
    return jsonify({"status": "failed", "message": message, **extra}), code


def _resolve_named_locations(payload):
    """Replace place-name endpoints with ORS coordinates before engine validation."""
    normalized = copy.deepcopy(payload)
    raw_requests = normalized.get("requests") if isinstance(normalized, dict) else None
    items = raw_requests if isinstance(raw_requests, list) else [normalized]
    labels = {}
    for item in items:
        if not isinstance(item, dict):
            continue
        for field in ("pickup", "drop"):
            point = item.get(field)
            if isinstance(point, str):
                place = point
                resolved = geocode_place(place)
                item[field] = {"lat": resolved["lat"], "lon": resolved["lon"]}
            elif isinstance(point, dict) and not (point.get("lat") is not None and point.get("lon") is not None):
                place = point.get("place") or point.get("name") or point.get("address")
                if place:
                    resolved = geocode_place(place)
                    item[field] = {"lat": resolved["lat"], "lon": resolved["lon"]}
                else:
                    continue
            elif isinstance(point, dict):
                continue
            else:
                continue
            labels[f"{resolved['lat']:.6f},{resolved['lon']:.6f}"] = resolved["label"]
    return normalized, labels


def _add_ors_data(routes, input_labels=None):
    """Attach road routes and cached place labels; ORS outages don't block dispatch."""
    for route in routes:
        points = []
        start = route.get("start")
        if start and start.get("lat") is not None and start.get("lon") is not None:
            points.append((float(start["lat"]), float(start["lon"])))
        points.extend((float(stop["lat"]), float(stop["lon"])) for stop in route.get("stops", []))
        try:
            road_route = ors_directions(points)
            if road_route:
                route["geometry"] = road_route["coordinates"]
                route["distance_m"] = road_route["distance_m"]
                route["duration_s"] = road_route["duration_s"]
                route["source"] = road_route["source"]
        except Exception as exc:
            log.warning("ORS directions unavailable for vehicle %s: %s", route.get("vehicle_id"), exc)

        labels = route.setdefault("labels", {})
        labels.update(input_labels or {})
        for stop in route.get("stops", []):
            lat, lon = float(stop["lat"]), float(stop["lon"])
            key = f"{lat:.6f},{lon:.6f}"
            try:
                label = reverse_geocode(round(lat, 6), round(lon, 6))
                if label:
                    labels.setdefault(key, label)
                    stop["label"] = label
            except Exception as exc:
                log.warning("ORS reverse geocoding unavailable for stop %s: %s", key, exc)


@trips_bp.route("/", methods=["GET"])
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def get_trips():
    """Return recent saved assignments for the frontend trip directory."""
    limit = max(1, min(request.args.get("limit", 100, type=int), 200))
    trips = Trip.objects.order_by("-created_at").limit(limit)
    return jsonify({
        "trips": [
            {
                "trip_id": str(trip.trip_id),
                "vehicle_id": trip.vehicle_id,
                "driver_id": trip.driver_id,
                "status": trip.status,
                "weight": trip.weight,
                "pickup": {"lat": trip.pickup.lat, "lon": trip.pickup.lon, "label": trip.pickup.label},
                "drop": {"lat": trip.drop.lat, "lon": trip.drop.lon, "label": trip.drop.label},
                "stops": [
                    {
                        "sequence": stop.sequence,
                        "type": stop.type,
                        "lat": stop.lat,
                        "lon": stop.lon,
                        "cumulative_km": stop.cumulative_km,
                        "label": stop.label,
                    }
                    for stop in (trip.stops or [])
                ],
                "route_total_km": trip.route_total_km,
                "geometry": trip.route_geometry or [],
                "route_duration_s": trip.route_duration_s,
                "eta_at": trip.eta_at.isoformat() if trip.eta_at else None,
                "started_at": trip.started_at.isoformat() if trip.started_at else None,
                "completed_at": trip.completed_at.isoformat() if trip.completed_at else None,
                "route_source": trip.route_source,
                "created_at": trip.created_at.isoformat() if trip.created_at else None,
            }
            for trip in trips
        ]
    }), 200


@trips_bp.route("/engine", methods=["GET"])
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def engine_health():
    """Quick check that the C++ extension can be imported."""
    try:
        return jsonify({"status": "success", **fleet.engine_status()}), 200
    except fleet.EngineUnavailableError as exc:
        return _fail(str(exc), 503)


@trips_bp.route("/requests", methods=["GET"])
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def get_dispatch_requests():
    status = request.args.get("status")
    filters = {"status": status.upper()} if status else {}
    records = DispatchRequest.objects(**filters).order_by("-created_at").limit(200)
    return jsonify({"requests": [item.to_dict() for item in records]}), 200


@trips_bp.route("/requests", methods=["POST"])
@role_required("ADMIN", "MANAGER")
def receive_dispatch_requests():
    payload = request.get_json(silent=True)
    try:
        payload, labels = _resolve_named_locations(payload)
        parsed = fleet.parse_requests(payload)
        for item in parsed:
            if DispatchRequest.objects(request_id=item.request_id).first():
                return _fail(f"request_id already exists: {item.request_id}", 409)
        docs = [DispatchRequest(
            request_id=item.request_id, weight=item.weight,
            pickup_lat=item.pickup_lat, pickup_lon=item.pickup_lon,
            drop_lat=item.drop_lat, drop_lon=item.drop_lon, priority=item.priority,
            pickup_label=labels.get(f"{item.pickup_lat:.6f},{item.pickup_lon:.6f}"),
            drop_label=labels.get(f"{item.drop_lat:.6f},{item.drop_lon:.6f}"),
        ) for item in parsed]
        for doc in docs:
            doc.save()
        enqueue_dispatch()
        return jsonify({"status": "success", "accepted": len(docs),
                        "request_ids": [doc.request_id for doc in docs]}), 202
    except fleet.DispatchInputError as exc:
        return _fail(str(exc), 400)
    except ORSError as exc:
        return _fail(str(exc), 422)
    except Exception:
        log.exception("failed to receive dispatch request")
        return _fail("Could not accept dispatch request", 500)


@trips_bp.route("/requests/<request_id>/retry", methods=["POST"])
@role_required("ADMIN", "MANAGER")
def retry_dispatch_request(request_id):
    item = DispatchRequest.objects(request_id=request_id).first()
    if not item:
        return _fail("Dispatch request not found", 404)
    if item.status != "BLOCKED":
        return _fail("Only blocked requests can be retried", 409)
    item.status, item.reason = "RECEIVED", None
    item.save()
    enqueue_dispatch()
    return jsonify({"status": "success", "request": item.to_dict()}), 202


@trips_bp.route("/<trip_id>/start", methods=["POST"])
@role_required("ADMIN", "MANAGER")
def start_trip(trip_id):
    trip = Trip.objects(trip_id=trip_id).first()
    if not trip:
        return _fail("Trip not found", 404)
    try:
        trip.start()
        return jsonify({"status": "success", "trip_id": str(trip.trip_id), "trip_status": trip.status}), 200
    except Exception as exc:
        return _fail(str(exc), 409)


@trips_bp.route("/<trip_id>/complete", methods=["POST"])
@role_required("ADMIN", "MANAGER")
def complete_trip(trip_id):
    trip = Trip.objects(trip_id=trip_id).first()
    if not trip:
        return _fail("Trip not found", 404)
    try:
        trip.complete()
        enqueue_dispatch()
        return jsonify({"status": "success", "trip_id": str(trip.trip_id), "trip_status": trip.status}), 200
    except Exception as exc:
        return _fail(str(exc), 409)


@trips_bp.route("/assign", methods=["POST"])
@role_required("ADMIN", "MANAGER")
def assign_trip():
    """
    Single request:
      {"weight": 1200, "pickup": {"lat": 19.07, "lon": 72.87},
       "drop": {"lat": 18.52, "lon": 73.85}, "priority": "HIGH", "request_id": "abc"}
    Batch:
      {"requests": [ {...}, {...} ]}
    Query params: ?debug=1 (include timings)   ?reserve=false (dry run, don't reserve)
    """
    payload = request.get_json(silent=True)
    if payload is None:
        return _fail("JSON body required", 400)

    reserve = None
    if "reserve" in request.args:
        reserve = request.args["reserve"].strip().lower() not in ("0", "false", "no")

    try:
        payload, place_labels = _resolve_named_locations(payload)
        result = fleet.assign(payload, reserve=reserve)
        _add_ors_data(result.get("routes", []), place_labels)
    except fleet.DispatchInputError as exc:
        return _fail(str(exc), 400)
    except ORSError as exc:
        return _fail(str(exc), 422)
    except fleet.ReservationConflictError as exc:
        return _fail(str(exc), 409)
    except fleet.EngineUnavailableError as exc:
        log.error("engine unavailable: %s", exc)
        return _fail(str(exc), 503)
    except fleet.EngineError as exc:
        log.error("engine error: %s", exc)
        return _fail("Optimization engine failed", 503)
    except PyMongoError:
        log.exception("database error during assign")
        return _fail("Database unavailable", 503)
    except Exception:
        log.exception("unexpected error during assign")
        return _fail("Internal error", 500)

    if not result["assignments"]:
        parsed_by_id = {item.request_id: item for item in fleet.parse_requests(payload)}
        for missed in result.get("unassigned", []):
            item = parsed_by_id.get(missed["request_id"])
            if not item:
                continue
            blocked = DispatchRequest.objects(request_id=item.request_id).first() or DispatchRequest(request_id=item.request_id)
            blocked.weight = item.weight
            blocked.pickup_lat, blocked.pickup_lon = item.pickup_lat, item.pickup_lon
            blocked.drop_lat, blocked.drop_lon = item.drop_lat, item.drop_lon
            blocked.priority, blocked.status, blocked.reason = item.priority, "BLOCKED", missed["reason"]
            blocked.save()
        return _fail("No trips could be assigned", 404,
                     unassigned=result["unassigned"])

    trip_ids = _save_trips(result, payload)
    if result["reserved"]:
        request_by_id = {item.request_id: item for item in fleet.parse_requests(payload)}
        for assignment, trip_id in zip(result["assignments"], trip_ids):
            item = request_by_id[assignment["request_id"]]
            dispatch_item = DispatchRequest.objects(request_id=item.request_id).first() or DispatchRequest(request_id=item.request_id)
            dispatch_item.weight = item.weight
            dispatch_item.pickup_lat, dispatch_item.pickup_lon = item.pickup_lat, item.pickup_lon
            dispatch_item.drop_lat, dispatch_item.drop_lon = item.drop_lat, item.drop_lon
            dispatch_item.priority = item.priority
            dispatch_item.status = "ASSIGNED"
            dispatch_item.reason = None
            dispatch_item.trip_id = trip_id
            dispatch_item.vehicle_id = assignment["vehicle_id"]
            dispatch_item.driver_id = assignment["driver_id"]
            dispatch_item.save()
    request_by_id = {item.request_id: item for item in fleet.parse_requests(payload)}
    for missed in result.get("unassigned", []):
        item = request_by_id.get(missed["request_id"])
        if not item:
            continue
        dispatch_item = DispatchRequest.objects(request_id=item.request_id).first() or DispatchRequest(request_id=item.request_id)
        dispatch_item.weight = item.weight
        dispatch_item.pickup_lat, dispatch_item.pickup_lon = item.pickup_lat, item.pickup_lon
        dispatch_item.drop_lat, dispatch_item.drop_lon = item.drop_lat, item.drop_lon
        dispatch_item.priority = item.priority
        dispatch_item.status, dispatch_item.reason = "BLOCKED", missed["reason"]
        dispatch_item.save()
    body = {
        "status": "success",
        "reserved": result["reserved"],
        "trip_ids": trip_ids,
        "assignments": result["assignments"],
        "routes": result["routes"],
        "unassigned": result["unassigned"],
    }
    if request.args.get("debug") == "1":
        body["timings_ms"] = result["timings_ms"]
        body["attempts"] = result["attempts"]
    return jsonify(body), 200

def _save_trips(result: dict, payload) -> list[str]:
    if not result["reserved"]:
        return []

    trips = Trip.from_result(result, fleet.parse_requests(payload))
    saved = []
    try:
        for trip in trips:
            trip.save()
            saved.append(trip)
    except Exception:
        log.exception("failed to save trips; rolling back reservations")
        for trip in saved:
            trip.delete()
        for trip in trips:
            release_vehicle(uuid.UUID(trip.vehicle_id), trip.weight)
        for driver_id in {trip.driver_id for trip in trips if trip.driver_id}:
            release_driver_if_idle(driver_id)
        raise
    return [str(t.trip_id) for t in trips]
