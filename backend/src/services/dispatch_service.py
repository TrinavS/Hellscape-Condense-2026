"""Coalesced background dispatch for persisted incoming requests."""

import logging
import os
import queue
import threading
import time
import uuid
from datetime import datetime, timezone

from ..models.dispatch_request import DispatchRequest
from ..models.trip import Trip
from . import fleet_engine_service as fleet
from .fleet_engine_service import release_driver_if_idle, release_vehicle

log = logging.getLogger(__name__)
_wake = queue.Queue(maxsize=1)
_start_lock = threading.Lock()
_started = False
_dispatch_lock = threading.Lock()


def enqueue_dispatch():
    global _started
    with _start_lock:
        if not _started:
            threading.Thread(target=_worker, name="automatic-dispatch", daemon=True).start()
            _started = True
    DispatchRequest.objects(status="BLOCKED", reason__in=[
        "NO_DRIVER", "NO_VEHICLE_IN_RANGE", "NO_COMPATIBLE_VEHICLE", "CAPACITY",
    ]).update(set__status="RECEIVED", set__reason=None, set__updated_at=datetime.now(timezone.utc))
    try:
        _wake.put_nowait(True)
    except queue.Full:
        pass


def _worker():
    delay = max(0.0, min(10.0, float(os.getenv("DISPATCH_BATCH_WINDOW_SECONDS", "2"))))
    while True:
        _wake.get()
        time.sleep(delay)
        try:
            dispatch_pending()
        except Exception:
            log.exception("automatic dispatch cycle failed")


def dispatch_pending():
    """Plan one batch of queued requests, retaining reasons for requests not assigned."""
    if not _dispatch_lock.acquire(blocking=False):
        return
    try:
        pending = []
        for _ in range(100):
            item = DispatchRequest.objects(status="RECEIVED").order_by("created_at").modify(
                new=True, set__status="PLANNED", set__reason=None,
                set__updated_at=datetime.now(timezone.utc),
            )
            if item is None:
                break
            pending.append(item)
        if not pending:
            return
        payload = {"requests": [{
            "request_id": item.request_id, "weight": item.weight,
            "pickup": {"lat": item.pickup_lat, "lon": item.pickup_lon},
            "drop": {"lat": item.drop_lat, "lon": item.drop_lon},
            "priority": item.priority,
        } for item in pending]}
        try:
            result = fleet.assign(payload, reserve=True)
            by_request = {item.request_id: item for item in pending}
            unassigned = {item["request_id"]: item["reason"] for item in result["unassigned"]}
            if result["reserved"] and result["assignments"]:
                trips = Trip.from_result(result, fleet.parse_requests(payload))
                labels_by_id = {item.request_id: item for item in pending}
                for trip in trips:
                    source = labels_by_id.get(trip.request_id)
                    if source:
                        trip.pickup.label = source.pickup_label
                        trip.drop.label = source.drop_label
                saved = []
                try:
                    for trip in trips:
                        trip.save()
                        saved.append(trip)
                except Exception:
                    for trip in saved:
                        trip.delete()
                    for trip in trips:
                        release_vehicle(uuid.UUID(trip.vehicle_id), trip.weight)
                    for driver_id in {trip.driver_id for trip in trips if trip.driver_id}:
                        release_driver_if_idle(driver_id)
                    raise
                trip_by_request = {trip.request_id: trip for trip in trips}
                for assignment in result["assignments"]:
                    item = by_request[assignment["request_id"]]
                    trip = trip_by_request[item.request_id]
                    item.status, item.trip_id = "ASSIGNED", str(trip.trip_id)
                    item.vehicle_id, item.driver_id = trip.vehicle_id, trip.driver_id
                    item.reason = None
                    item.save()
            for request_id, reason in unassigned.items():
                item = by_request.get(request_id)
                if item:
                    item.status, item.reason = "BLOCKED", reason
                    item.save()
            log.info("automatic dispatch assigned=%d blocked=%d", len(result["assignments"]), len(unassigned))
        except Exception as exc:
            log.exception("automatic dispatch failed for %d request(s)", len(pending))
            for item in pending:
                if item.status == "PLANNED":
                    item.status, item.reason = "BLOCKED", f"DISPATCH_ERROR: {exc}"[:500]
                    item.save()
    finally:
        _dispatch_lock.release()
