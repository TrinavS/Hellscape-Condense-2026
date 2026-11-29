"""
fleet_engine_service.py

Bridge between Flask/MongoDB and the C++ `fleet_engine` extension.

Flow for one call to assign():
  1. validate + parse the request(s)
  2. Mongo $near query (2dsphere) -> small candidate set (AVAILABLE, enough free capacity)
  3. convert candidates/requests/available drivers to C++ engine objects
  4. FleetManagement.optimize(...)      (GIL released inside C++)
  5. decode the FleetPlan into plain Python data (+ cumulative km per route)
  6. atomically claim chosen drivers and reserve vehicle capacity; on a race,
     exclude the contested driver or vehicle and re-plan

Mongo vehicle fields assumed (rename the F_* constants below if yours differ):
  _id (vehicle_id UUID), status, required_license_type, max_capacity,
  current_load, free_capacity,
  location = GeoJSON Point {type: "Point", coordinates: [lon, lat]}  (LONGITUDE FIRST)
  Drivers are read from the `driver` collection using status, license_type,
  and experience_years.

Env vars (all optional):
  FLEET_ENGINE_PATH            dir containing fleet_engine*.so (default backend/core/build)
  DISPATCH_K                   max candidates per request            (default 30)
  DISPATCH_RADIUS_STEPS_M      comma list of search radii in meters  (default 2000,5000,10000,25000)
  DISPATCH_MAX_RETRIES         reservation retries after a race      (default 3)
  DISPATCH_RESERVE             reserve capacity after planning       (default true)
  DISPATCH_MAX_ASSIGNMENT_ROUNDS  passed to FleetManagement(...)     (default: engine default)
"""
from __future__ import annotations

import logging
import math
import os
import sys
import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from pymongo import ReturnDocument

from ..db.db import get_collection

log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Mongo field names (single place to change if your schema differs)
# ---------------------------------------------------------------------------
VEHICLE_COLLECTION = "vehicle"
DRIVER_COLLECTION = "driver"
TRIP_COLLECTION = "trip"
F_LOCATION = "location"
F_STATUS = "status"
F_MAX_CAP = "max_capacity"
F_LOAD = "current_load"
F_FREE = "free_capacity"
F_REQUIRED_LICENSE = "required_license_type"
F_LICENSE_TYPE = "license_type"
F_EXPERIENCE = "experience_years"

_PROJECTION = {
    F_STATUS: 1, F_MAX_CAP: 1, F_LOAD: 1, F_FREE: 1, F_LOCATION: 1,
    F_REQUIRED_LICENSE: 1,
}
_DRIVER_PROJECTION = {
    F_STATUS: 1, F_LICENSE_TYPE: 1, F_EXPERIENCE: 1,
}

MAX_BATCH_SIZE = 200
_PRIORITIES = {"LOW", "MEDIUM", "HIGH", "URGENT"}
_EARTH_RADIUS_KM = 6371.0  # same constant the C++ CostCalculator uses


# ---------------------------------------------------------------------------
# Exceptions (the route maps these to HTTP codes)
# ---------------------------------------------------------------------------
class DispatchInputError(ValueError):
    """Bad client input -> 400."""


class EngineUnavailableError(RuntimeError):
    """fleet_engine could not be imported (not built / wrong path) -> 503."""


class EngineError(RuntimeError):
    """The C++ engine (or the conversion to it) failed -> 503."""


class ReservationConflictError(RuntimeError):
    """Vehicles kept getting taken by other requests -> 409."""


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------
def _env_int(name: str, default: int, minimum: int = 0) -> int:
    try:
        return max(minimum, int(os.getenv(name, default)))
    except (TypeError, ValueError):
        return default


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_radius_steps(default: tuple[int, ...]) -> tuple[int, ...]:
    raw = os.getenv("DISPATCH_RADIUS_STEPS_M")
    if not raw:
        return default
    try:
        steps = sorted({int(x) for x in raw.split(",") if x.strip() and int(x) > 0})
        return tuple(steps) or default
    except ValueError:
        return default


@dataclass(frozen=True)
class DispatchSettings:
    k: int = 30
    radius_steps_m: tuple[int, ...] = (2000, 5000, 10000, 25000)
    max_retries: int = 3
    reserve: bool = True
    max_assignment_rounds: Optional[int] = None

    @classmethod
    def from_env(cls) -> "DispatchSettings":
        rounds = os.getenv("DISPATCH_MAX_ASSIGNMENT_ROUNDS")
        return cls(
            k=_env_int("DISPATCH_K", 30, minimum=1),
            radius_steps_m=_env_radius_steps((2000, 5000, 10000, 25000)),
            max_retries=_env_int("DISPATCH_MAX_RETRIES", 3),
            reserve=_env_bool("DISPATCH_RESERVE", True),
            max_assignment_rounds=int(rounds) if rounds and rounds.isdigit() else None,
        )


# ---------------------------------------------------------------------------
# Engine loading (lazy, so the app still boots if the .so isn't built)
# ---------------------------------------------------------------------------
_engine = None
_engine_lock = threading.Lock()


def _engine_dir() -> Path:
    override = os.getenv("FLEET_ENGINE_PATH")
    if override:
        return Path(override)
    # this file: backend/src/services/fleet_engine_service.py -> backend/core/build
    return Path(__file__).resolve().parents[2] / "core" / "build"


def _load_engine():
    global _engine
    if _engine is not None:
        return _engine
    with _engine_lock:
        if _engine is None:
            path = str(_engine_dir())
            if path not in sys.path:
                sys.path.insert(0, path)
            try:
                import fleet_engine  # type: ignore
            except ImportError as exc:
                raise EngineUnavailableError(
                    f"fleet_engine is not available (looked in {path}). "
                    "Build it with: cmake -S backend/core -B backend/core/build && "
                    "cmake --build backend/core/build -j"
                ) from exc
            _engine = fleet_engine
    return _engine


def engine_status() -> dict[str, Any]:
    fe = _load_engine()
    return {"engine": "ok", "module": getattr(fe, "__doc__", None)}


# ---------------------------------------------------------------------------
# Request parsing / validation
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class DispatchRequest:
    request_id: str
    weight: float
    pickup_lat: float
    pickup_lon: float
    drop_lat: float
    drop_lon: float
    priority: str = "MEDIUM"


def _number(value: Any, name: str, lo: Optional[float] = None, hi: Optional[float] = None,
            exclusive_lo: bool = False) -> float:
    if isinstance(value, bool) or value is None:
        raise DispatchInputError(f"{name} must be a number")
    try:
        num = float(value)
    except (TypeError, ValueError):
        raise DispatchInputError(f"{name} must be a number") from None
    if not math.isfinite(num):
        raise DispatchInputError(f"{name} must be a finite number")
    if lo is not None and (num <= lo if exclusive_lo else num < lo):
        raise DispatchInputError(f"{name} must be {'>' if exclusive_lo else '>='} {lo}")
    if hi is not None and num > hi:
        raise DispatchInputError(f"{name} must be <= {hi}")
    return num


def _point(raw: Any, name: str) -> tuple[float, float]:
    if not isinstance(raw, dict):
        raise DispatchInputError(f"{name} must be an object like {{\"lat\": .., \"lon\": ..}}")
    lat = _number(raw.get("lat"), f"{name}.lat", -90.0, 90.0)
    lon = _number(raw.get("lon"), f"{name}.lon", -180.0, 180.0)
    return lat, lon


def _parse_one(item: Any, index: int) -> DispatchRequest:
    if not isinstance(item, dict):
        raise DispatchInputError(f"request #{index} must be an object")
    weight = _number(item.get("weight"), "weight", 0.0, exclusive_lo=True)
    p_lat, p_lon = _point(item.get("pickup"), "pickup")
    d_lat, d_lon = _point(item.get("drop"), "drop")
    priority = str(item.get("priority", "MEDIUM")).upper()
    if priority not in _PRIORITIES:
        raise DispatchInputError(f"priority must be one of {sorted(_PRIORITIES)}")
    request_id = str(item.get("request_id", index + 1))
    return DispatchRequest(request_id, weight, p_lat, p_lon, d_lat, d_lon, priority)


def parse_requests(payload: Any) -> list[DispatchRequest]:
    """Accepts one request object, or {"requests": [ ... ]} for a batch."""
    if not isinstance(payload, dict):
        raise DispatchInputError("JSON object body required")
    raw = payload.get("requests")
    if raw is None:
        raw = [payload]
    if not isinstance(raw, list) or not raw:
        raise DispatchInputError("requests must be a non-empty list")
    if len(raw) > MAX_BATCH_SIZE:
        raise DispatchInputError(f"at most {MAX_BATCH_SIZE} requests per call")
    parsed = [_parse_one(item, i) for i, item in enumerate(raw)]
    ids = [r.request_id for r in parsed]
    if len(set(ids)) != len(ids):
        raise DispatchInputError("request_id values must be unique within a batch")
    return parsed


# ---------------------------------------------------------------------------
# Mongo: spatial candidate search
# ---------------------------------------------------------------------------
def _coords(doc: dict) -> Optional[tuple[float, float]]:
    """Return (lat, lon) from the GeoJSON point, or None if malformed."""
    try:
        lon, lat = doc[F_LOCATION]["coordinates"]
        return float(lat), float(lon)
    except (KeyError, TypeError, ValueError):
        return None


def _nearest_for(req: DispatchRequest, settings: DispatchSettings, exclude_ids: set) -> list[dict]:
    """Nearest K AVAILABLE vehicles with enough free capacity, widening the radius until K found."""
    coll = get_collection(VEHICLE_COLLECTION)
    base: dict[str, Any] = {F_STATUS: "AVAILABLE", F_FREE: {"$gte": req.weight}}
    if exclude_ids:
        base["_id"] = {"$nin": list(exclude_ids)}

    docs: list[dict] = []
    for radius in settings.radius_steps_m:
        query = dict(base)
        query[F_LOCATION] = {
            "$near": {
                "$geometry": {"type": "Point", "coordinates": [req.pickup_lon, req.pickup_lat]},
                "$maxDistance": radius,
            }
        }
        docs = list(coll.find(query, _PROJECTION).limit(settings.k))
        if len(docs) >= settings.k:
            break
    return docs


def find_candidates(requests: list[DispatchRequest], settings: DispatchSettings,
                    exclude_ids: set) -> list[dict]:
    """Union (deduplicated) of the nearest candidates for every request in the batch."""
    found: dict[Any, dict] = {}
    for req in requests:
        for doc in _nearest_for(req, settings, exclude_ids):
            if _coords(doc) is not None:
                found.setdefault(doc["_id"], doc)
    return list(found.values())


def find_available_drivers(exclude_ids: set) -> list[dict]:
    """Return all currently available drivers, excluding drivers lost to a race."""
    query: dict[str, Any] = {F_STATUS: "AVAILABLE"}
    if exclude_ids:
        query["_id"] = {"$nin": list(exclude_ids)}
    return list(
        get_collection(DRIVER_COLLECTION)
        .find(query, _DRIVER_PROJECTION)
        .sort([(F_EXPERIENCE, -1), ("_id", 1)])
    )


# ---------------------------------------------------------------------------
# Engine call + plan decoding
# ---------------------------------------------------------------------------
def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = p2 - p1
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * _EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def _engine_status(fe, mongo_status: str):
    # Mongo spells MAINTENANCE; the C++ enum spells it MAINTAINANCE.
    mapping = {
        "AVAILABLE": fe.Status.AVAILABLE,
        "ON_DELIVERY": fe.Status.ON_DELIVERY,
        "MAINTENANCE": fe.Status.MAINTAINANCE,
    }
    return mapping.get(mongo_status, fe.Status.MAINTAINANCE)


def _run_engine(candidates: list[dict], drivers_docs: list[dict],
                requests: list[DispatchRequest], settings: DispatchSettings
                ) -> tuple[dict[str, Any], dict[Any, float], dict[Any, Any]]:
    """
    Returns (decoded_result, per_vehicle_weight, per_vehicle_driver).
    Engine ids are 1-based list positions (avoids 0/-1 sentinel collisions);
    they are mapped back to Mongo UUIDs / request_ids here.
    """
    fe = _load_engine()
    try:
        vehicle_by_eid: dict[int, dict] = {}
        vehicles = []
        for i, doc in enumerate(candidates, start=1):
            lat, lon = _coords(doc)  # type: ignore[misc]
            max_cap = float(doc[F_MAX_CAP])
            load = float(doc.get(F_LOAD) or 0.0)
            required_license = str(doc.get(F_REQUIRED_LICENSE) or "HMV").upper()
            required_license_type = getattr(fe.LicenseType, required_license)
            vehicles.append(fe.Vehicle(i, load, max_cap, _engine_status(fe, doc.get(F_STATUS, "")),
                                       fe.Position(lat, lon), required_license_type))
            vehicle_by_eid[i] = doc

        driver_by_eid: dict[int, dict] = {}
        drivers = []
        for doc in drivers_docs:
            license_type = str(doc.get(F_LICENSE_TYPE) or "").upper()
            try:
                engine_license = getattr(fe.LicenseType, license_type)
            except AttributeError:
                # Legacy or malformed records must not become a compatible driver.
                continue
            eid = len(drivers) + 1
            drivers.append(fe.Driver(
                eid,
                fe.DriverStatus.AVAILABLE,
                engine_license,
                max(0, int(doc.get(F_EXPERIENCE) or 0)),
            ))
            driver_by_eid[eid] = doc

        request_by_eid: dict[int, DispatchRequest] = {}
        deliveries = []
        for i, req in enumerate(requests, start=1):
            deliveries.append(fe.Delivery(
                i,
                fe.Position(req.pickup_lat, req.pickup_lon),
                fe.Position(req.drop_lat, req.drop_lon),
                req.weight,
                getattr(fe.Priority, req.priority),
                fe.DeliveryStatus.PENDING,
                -1,   # assigned vehicle id: "none"  (check Delivery.hpp if -1 isn't the sentinel)
                0,    # trailing long param of the Delivery ctor (check Delivery.hpp)
            ))
            request_by_eid[i] = req

        manager = (fe.FleetManagement(settings.max_assignment_rounds)
                   if settings.max_assignment_rounds else fe.FleetManagement())
        plan = manager.optimize(vehicles, deliveries, drivers)

        # ---- decode into plain Python (C++ objects never leave this function) ----
        assignments = []
        per_vehicle_weight: dict[Any, float] = {}
        per_vehicle_driver: dict[Any, Any] = {}
        assigned_requests: set[int] = set()
        driver_by_vehicle_eid: dict[int, dict] = {}
        for assignment in plan.driver_assignments:
            driver_doc = driver_by_eid[assignment.get_driver_id()]
            driver_by_vehicle_eid[assignment.get_vehicle_id()] = driver_doc

        for a in plan.assignments:
            doc = vehicle_by_eid[a.get_vehicle_id()]
            req = request_by_eid[a.get_delivery_id()]
            driver_doc = driver_by_vehicle_eid.get(a.get_vehicle_id())
            if driver_doc is None:
                raise RuntimeError("engine returned a vehicle assignment without a driver")
            assigned_requests.add(a.get_delivery_id())
            per_vehicle_weight[doc["_id"]] = per_vehicle_weight.get(doc["_id"], 0.0) + req.weight
            per_vehicle_driver[doc["_id"]] = driver_doc["_id"]
            assignments.append({
                "request_id": req.request_id,
                "vehicle_id": str(doc["_id"]),
                "driver_id": str(driver_doc["_id"]),
            })

        routes = []
        for r in plan.routes:
            doc = vehicle_by_eid[r.vehicle_id]
            cur_lat, cur_lon = _coords(doc)  # type: ignore[misc]
            route_start = {"lat": cur_lat, "lon": cur_lon}
            cumulative = 0.0
            stops = []
            for s in r.stops:
                req = request_by_eid[s.get_delivery_id()]
                is_pickup = s.get_type() == fe.StopType.PICKUP
                lat, lon = ((req.pickup_lat, req.pickup_lon) if is_pickup
                            else (req.drop_lat, req.drop_lon))
                cumulative += _haversine_km(cur_lat, cur_lon, lat, lon)
                cur_lat, cur_lon = lat, lon
                stops.append({
                    "request_id": req.request_id,
                    "type": "PICKUP" if is_pickup else "DROPOFF",
                    "lat": lat,
                    "lon": lon,
                    "cumulative_km": round(cumulative, 3),
                })
            driver_doc = driver_by_vehicle_eid.get(r.vehicle_id)
            if driver_doc is None:
                raise RuntimeError("engine returned a route without a driver")
            routes.append({
                "vehicle_id": str(doc["_id"]),
                "driver_id": str(driver_doc["_id"]),
                "start": route_start,
                "stops": stops,
                "total_km": round(cumulative, 3),
            })

        unassigned = []
        reported: set[int] = set()
        for u in plan.unassigned:
            reason = getattr(u.reason, "name", u.reason)
            reported.add(u.delivery_id)
            unassigned.append({"request_id": request_by_eid[u.delivery_id].request_id,
                               "reason": str(reason)})
        # Defensive: anything the engine neither assigned nor reported is still surfaced.
        for eid, req in request_by_eid.items():
            if eid not in assigned_requests and eid not in reported:
                unassigned.append({"request_id": req.request_id, "reason": "UNKNOWN"})

    except EngineUnavailableError:
        raise
    except Exception as exc:  # C++ exceptions surface as RuntimeError/ValueError etc.
        raise EngineError(str(exc)) from exc

    return {
        "assignments": assignments,
        "routes": routes,
        "unassigned": unassigned,
    }, per_vehicle_weight, per_vehicle_driver


# ---------------------------------------------------------------------------
# Atomic reservation
# ---------------------------------------------------------------------------
def _rollback(coll, reserved: list[tuple[Any, float]]) -> None:
    for vid, weight in reserved:
        try:
            coll.update_one({"_id": vid}, {"$inc": {F_LOAD: -weight, F_FREE: weight}})
        except Exception:  # never let a rollback failure mask the original problem
            log.exception("rollback failed for vehicle %s (weight %s)", vid, weight)


def release_driver_if_idle(driver_id: Any) -> bool:
    """Make a driver available once they have no saved draft or ongoing trips."""
    try:
        active_trip = get_collection(TRIP_COLLECTION).find_one(
            {
                "driver_id": str(driver_id),
                "status": {"$in": ["DRAFT", "ONGOING"]},
            },
            {"_id": 1},
        )
        if active_trip is not None:
            return False
        driver_keys = [driver_id]
        try:
            parsed_uuid = uuid.UUID(str(driver_id))
            if parsed_uuid not in driver_keys:
                driver_keys.append(parsed_uuid)
        except (TypeError, ValueError, AttributeError):
            pass

        drivers = get_collection(DRIVER_COLLECTION)
        for driver_key in driver_keys:
            result = drivers.update_one(
                {"_id": driver_key, F_STATUS: "ON_TRIP"},
                {"$set": {F_STATUS: "AVAILABLE", "updated_at": datetime.now(timezone.utc)}},
            )
            if result.modified_count == 1:
                return True
        return False
    except Exception:
        log.exception("failed to release driver %s", driver_id)
        return False


def _rollback_drivers(claimed: list[Any]) -> None:
    for driver_id in claimed:
        release_driver_if_idle(driver_id)


def _reserve(per_vehicle_weight: dict[Any, float],
             per_vehicle_driver: dict[Any, Any]) -> Optional[tuple[str, Any]]:
    """
    Claim every selected driver and reserve each selected vehicle.
    All-or-nothing: on a conflict, undo prior claims/reservations and return
    ("driver"|"vehicle", id). Returns None after a complete reservation.
    """
    missing_driver = set(per_vehicle_weight).difference(per_vehicle_driver)
    if missing_driver:
        raise EngineError("engine returned a used vehicle without a driver")

    vehicle_coll = get_collection(VEHICLE_COLLECTION)
    driver_coll = get_collection(DRIVER_COLLECTION)
    reserved_vehicles: list[tuple[Any, float]] = []
    claimed_drivers: list[Any] = []
    now = datetime.now(timezone.utc)
    unique_drivers = sorted(set(per_vehicle_driver.values()), key=str)
    try:
        for driver_id in unique_drivers:
            doc = driver_coll.find_one_and_update(
                {"_id": driver_id, F_STATUS: "AVAILABLE"},
                {"$set": {F_STATUS: "ON_TRIP", "updated_at": now}},
                projection={"_id": 1},
                return_document=ReturnDocument.AFTER,
            )
            if doc is None:
                _rollback_drivers(claimed_drivers)
                return ("driver", driver_id)
            claimed_drivers.append(driver_id)

        for vehicle_id, weight in per_vehicle_weight.items():
            doc = vehicle_coll.find_one_and_update(
                {"_id": vehicle_id, F_STATUS: "AVAILABLE", F_FREE: {"$gte": weight}},
                {"$inc": {F_LOAD: weight, F_FREE: -weight}, "$set": {"updated_at": now}},
                projection={"_id": 1},
                return_document=ReturnDocument.AFTER,
            )
            if doc is None:
                _rollback(vehicle_coll, reserved_vehicles)
                _rollback_drivers(claimed_drivers)
                return ("vehicle", vehicle_id)
            reserved_vehicles.append((vehicle_id, weight))
    except Exception:
        _rollback(vehicle_coll, reserved_vehicles)
        _rollback_drivers(claimed_drivers)
        raise
    return None


def release_vehicle(vehicle_id: Any, weight: float) -> bool:
    """Inverse of a reservation (for trip completion/cancellation)."""
    coll = get_collection(VEHICLE_COLLECTION)
    res = coll.update_one(
        {"_id": vehicle_id},
        {"$inc": {F_LOAD: -weight, F_FREE: weight}, "$set": {"updated_at": datetime.now(timezone.utc)}},
    )
    return res.modified_count == 1


# ---------------------------------------------------------------------------
# Public entry point
# ---------------------------------------------------------------------------
def assign(payload: Any, settings: Optional[DispatchSettings] = None,
           reserve: Optional[bool] = None) -> dict[str, Any]:
    settings = settings or DispatchSettings.from_env()
    do_reserve = settings.reserve if reserve is None else reserve
    requests = parse_requests(payload)

    exclude: set = set()
    exclude_drivers: set = set()
    mongo_ms = engine_ms = reserve_ms = 0.0
    attempts = 0
    t_total = time.perf_counter()
    result: dict[str, Any] = {}
    reserved = False

    for _ in range(settings.max_retries + 1):
        attempts += 1

        t = time.perf_counter()
        candidates = find_candidates(requests, settings, exclude)
        available_drivers = find_available_drivers(exclude_drivers)
        mongo_ms += (time.perf_counter() - t) * 1000

        if not candidates:
            result = {
                "assignments": [], "routes": [],
                "unassigned": [{"request_id": r.request_id, "reason": "NO_VEHICLE_IN_RANGE"}
                               for r in requests],
            }
            break

        t = time.perf_counter()
        result, per_vehicle_weight, per_vehicle_driver = _run_engine(
            candidates, available_drivers, requests, settings)
        engine_ms += (time.perf_counter() - t) * 1000

        if not do_reserve or not result["assignments"]:
            break

        t = time.perf_counter()
        conflict = _reserve(per_vehicle_weight, per_vehicle_driver)
        reserve_ms += (time.perf_counter() - t) * 1000
        if conflict is None:
            reserved = True
            break
        conflict_type, conflict_id = conflict
        if conflict_type == "driver":
            log.info("driver %s was taken by another request; re-planning without them", conflict_id)
            exclude_drivers.add(conflict_id)
        else:
            log.info("vehicle %s was taken by another request; re-planning without it", conflict_id)
            exclude.add(conflict_id)
    else:
        raise ReservationConflictError(
            "Vehicles were taken by other requests while planning; please retry")

    result["reserved"] = reserved
    result["attempts"] = attempts
    result["timings_ms"] = {
        "mongo": round(mongo_ms, 2),
        "engine": round(engine_ms, 2),
        "reserve": round(reserve_ms, 2),
        "total": round((time.perf_counter() - t_total) * 1000, 2),
    }
    log.info("assign: %d request(s), %d assigned, attempts=%d, timings=%s",
             len(requests), len(result["assignments"]), attempts, result["timings_ms"])
    return result
