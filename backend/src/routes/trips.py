import logging
import uuid 
from flask import Blueprint, jsonify, request
from pymongo.errors import PyMongoError

from ..utils.permissions import role_required

from ..services import fleet_engine_service as fleet
from ..models.trip import Trip
from ..services.fleet_engine_service import release_driver_if_idle, release_vehicle

log = logging.getLogger(__name__)

trips_bp = Blueprint("trips", __name__, url_prefix="/api/trip")


def _fail(message: str, code: int, **extra):
    return jsonify({"status": "failed", "message": message, **extra}), code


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
                "pickup": {"lat": trip.pickup.lat, "lon": trip.pickup.lon},
                "drop": {"lat": trip.drop.lat, "lon": trip.drop.lon},
                "stops": [
                    {
                        "sequence": stop.sequence,
                        "type": stop.type,
                        "lat": stop.lat,
                        "lon": stop.lon,
                        "cumulative_km": stop.cumulative_km,
                    }
                    for stop in (trip.stops or [])
                ],
                "route_total_km": trip.route_total_km,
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
        result = fleet.assign(payload, reserve=reserve)
    except fleet.DispatchInputError as exc:
        return _fail(str(exc), 400)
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
        return _fail("No trips could be assigned", 404,
                     unassigned=result["unassigned"])

    trip_ids = _save_trips(result, payload)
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
