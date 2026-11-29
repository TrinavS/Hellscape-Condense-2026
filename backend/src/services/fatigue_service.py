"""Driver shift timing, break logging, and explainable fatigue estimates."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from ..models.driver import Driver
from ..models.driver_fatigue import DriverBreak, DriverFatigue

RESTORATIVE_BREAK_SECONDS = 30 * 60


class FatigueStateError(ValueError):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _driver_uuid(value: str | UUID) -> UUID:
    try:
        return value if isinstance(value, UUID) else UUID(str(value))
    except (TypeError, ValueError, AttributeError) as exc:
        raise FatigueStateError("Invalid driver ID") from exc


def _active_trip(driver_id: UUID):
    from ..models.trip import Trip

    return Trip.objects(driver_id=str(driver_id), status="ONGOING").order_by("started_at").first()


def _session_for(driver_id: UUID, seed_from_trip: bool = False, now: datetime | None = None):
    now = now or _now()
    session = DriverFatigue.objects(driver_id=driver_id).order_by("-shift_started_at").first()
    if session and session.shift_ended_at is None:
        return session

    if seed_from_trip:
        trip = _active_trip(driver_id)
        if trip:
            started_at = _utc(trip.started_at) or now
            session = DriverFatigue(
                driver_id=driver_id,
                shift_started_at=started_at,
                driving_started_at=started_at,
            )
            session.save()
            return session
    return None


def driver_is_on_break(driver_id: str | UUID) -> bool:
    normalized = _driver_uuid(driver_id)
    session = DriverFatigue.objects(driver_id=normalized, shift_ended_at=None).order_by("-shift_started_at").first()
    return bool(session and session.break_started_at)


def start_driving(driver_id: str | UUID, at: datetime | None = None) -> bool:
    """Start/resume a driving interval; repeated moving events are idempotent."""
    normalized = _driver_uuid(driver_id)
    if not Driver.objects(driver_id=normalized).first():
        return False
    now = _utc(at) or _now()
    session = _session_for(normalized, now=now)
    if session is None:
        session = DriverFatigue(driver_id=normalized, shift_started_at=now)
    if session.break_started_at:
        return False
    if session.driving_started_at is None:
        session.driving_started_at = now
    session.save()
    return True


def stop_driving(driver_id: str | UUID, at: datetime | None = None) -> bool:
    """Close the current driving interval and add it to shift totals."""
    normalized = _driver_uuid(driver_id)
    now = _utc(at) or _now()
    session = DriverFatigue.objects(driver_id=normalized, shift_ended_at=None).order_by("-shift_started_at").first()
    if not session or not session.driving_started_at:
        return False
    elapsed = max(0, (now - _utc(session.driving_started_at)).total_seconds())
    session.total_drive_seconds = (session.total_drive_seconds or 0) + elapsed
    session.continuous_drive_seconds = (session.continuous_drive_seconds or 0) + elapsed
    session.driving_started_at = None
    session.save()
    return True


def stop_driving_if_idle(driver_id: str | UUID, at: datetime | None = None) -> bool:
    normalized = _driver_uuid(driver_id)
    if _active_trip(normalized):
        return False
    return stop_driving(normalized, at)


def start_break(driver_id: str | UUID) -> dict:
    normalized = _driver_uuid(driver_id)
    now = _now()
    session = _session_for(normalized, seed_from_trip=True, now=now)
    if not session:
        raise FatigueStateError("Start a trip before recording a driver break.")
    if session.break_started_at:
        raise FatigueStateError("This driver is already on a recorded break.")

    if session.driving_started_at:
        elapsed = max(0, (now - _utc(session.driving_started_at)).total_seconds())
        session.total_drive_seconds = (session.total_drive_seconds or 0) + elapsed
        session.continuous_drive_seconds = (session.continuous_drive_seconds or 0) + elapsed
        session.driving_started_at = None

    session.break_started_at = now
    session.breaks.append(DriverBreak(started_at=now))
    session.save()
    return _driver_summary(Driver.objects(driver_id=normalized).first(), session, now)


def end_break(driver_id: str | UUID) -> dict:
    normalized = _driver_uuid(driver_id)
    now = _now()
    session = DriverFatigue.objects(driver_id=normalized, shift_ended_at=None).order_by("-shift_started_at").first()
    if not session or not session.break_started_at:
        raise FatigueStateError("This driver has no recorded break in progress.")

    started_at = _utc(session.break_started_at)
    duration = max(0, int((now - started_at).total_seconds()))
    current = session.breaks[-1] if session.breaks else None
    if current and current.ended_at is None:
        current.ended_at = now
        current.duration_seconds = duration
    session.break_started_at = None
    if duration >= RESTORATIVE_BREAK_SECONDS:
        session.continuous_drive_seconds = 0

    if _active_trip(normalized):
        session.driving_started_at = now
    session.save()
    return _driver_summary(Driver.objects(driver_id=normalized).first(), session, now)


def end_shift(driver_id: str | UUID) -> dict:
    normalized = _driver_uuid(driver_id)
    now = _now()
    session = DriverFatigue.objects(driver_id=normalized, shift_ended_at=None).order_by("-shift_started_at").first()
    if not session:
        raise FatigueStateError("This driver has no active fatigue shift.")
    if _active_trip(normalized):
        raise FatigueStateError("Complete the active trip before ending this shift.")

    if session.driving_started_at:
        elapsed = max(0, (now - _utc(session.driving_started_at)).total_seconds())
        session.total_drive_seconds = (session.total_drive_seconds or 0) + elapsed
        session.continuous_drive_seconds = (session.continuous_drive_seconds or 0) + elapsed
        session.driving_started_at = None
    if session.break_started_at:
        duration = max(0, int((now - _utc(session.break_started_at)).total_seconds()))
        current = session.breaks[-1] if session.breaks else None
        if current and current.ended_at is None:
            current.ended_at = now
            current.duration_seconds = duration
        session.break_started_at = None
        if duration >= RESTORATIVE_BREAK_SECONDS:
            session.continuous_drive_seconds = 0
    session.shift_ended_at = now
    session.save()
    return _driver_summary(Driver.objects(driver_id=normalized).first(), session, now)


def _driver_summary(driver, session: DriverFatigue | None, now: datetime) -> dict:
    if not driver:
        return {}
    active_trip = _active_trip(driver.driver_id)

    if session is None:
        trip = active_trip
        if not trip or not trip.started_at:
            return {
                "driver_id": str(driver.driver_id),
                "driver_name": driver.name,
                "driver_status": driver.status,
                "data_reported": False,
                "fatigue_score": None,
                "fatigue_level": "NOT_REPORTED",
                "shift_active": False,
                "shift_started_at": None,
                "shift_ended_at": None,
                "continuous_driving_minutes": None,
                "total_driving_minutes": None,
                "break_count": None,
                "completed_break_count": None,
                "restorative_break_count": None,
                "total_break_minutes": None,
                "last_break_ended_at": None,
                "is_driving": False,
                "trip_active": False,
                "on_break": False,
                "break_started_at": None,
                "updated_at": None,
            }
        shift_started_at = _utc(trip.started_at)
        driving_seconds = max(0, (now - shift_started_at).total_seconds())
        continuous_seconds = driving_seconds
        break_seconds = 0
        break_count = completed_break_count = restorative_break_count = 0
        break_recovery_points = 0
        last_break_ended_at = None
        shift_ended_at = None
        driving_started_at = shift_started_at
        break_started_at = None
        updated_at = shift_started_at
    else:
        driving_started_at = _utc(session.driving_started_at)
        break_started_at = _utc(session.break_started_at)
        shift_started_at = _utc(session.shift_started_at)
        shift_ended_at = _utc(session.shift_ended_at)
        active_driving_seconds = max(0, (now - driving_started_at).total_seconds()) if driving_started_at else 0
        driving_seconds = (session.total_drive_seconds or 0) + active_driving_seconds
        continuous_seconds = (session.continuous_drive_seconds or 0) + active_driving_seconds
        if break_started_at and (now - break_started_at).total_seconds() >= RESTORATIVE_BREAK_SECONDS:
            continuous_seconds = 0
        break_seconds = 0
        completed_break_count = 0
        restorative_break_count = 0
        break_recovery_points = 0
        last_break_ended_at = None
        for item in session.breaks:
            duration = item.duration_seconds or 0
            if item.ended_at:
                completed_break_count += 1
                duration = duration or max(0, int((_utc(item.ended_at) - _utc(item.started_at)).total_seconds()))
                last_break_ended_at = _utc(item.ended_at)
                if duration >= RESTORATIVE_BREAK_SECONDS:
                    restorative_break_count += 1
            elif break_started_at:
                duration = max(0, int((now - break_started_at).total_seconds()))
            break_seconds += duration
            # A logged break gives modest recovery credit for its duration and count.
            # Credit is capped per break and across the shift to avoid short frequent
            # breaks masking a large amount of driving time.
            break_recovery_points += min(10, 2 + min(duration / 60, 40) * 0.2)
        break_count = len(session.breaks)
        updated_at = _utc(session.updated_at)

    total_hours = driving_seconds / 3600
    continuous_hours = continuous_seconds / 3600
    driving_score = min(60, continuous_hours * 18) + min(30, total_hours * 3)
    score = max(0, round(driving_score - min(20, break_recovery_points)))
    level = "HIGH" if score >= 70 else "MEDIUM" if score >= 40 else "LOW"
    return {
        "driver_id": str(driver.driver_id),
        "driver_name": driver.name,
        "driver_status": driver.status,
        "data_reported": True,
        "fatigue_score": score,
        "fatigue_level": level,
        "shift_active": shift_ended_at is None,
        "shift_started_at": shift_started_at.isoformat() if shift_started_at else None,
        "shift_ended_at": shift_ended_at.isoformat() if shift_ended_at else None,
        "continuous_driving_minutes": round(continuous_seconds / 60, 1),
        "total_driving_minutes": round(driving_seconds / 60, 1),
        "break_count": break_count,
        "completed_break_count": completed_break_count,
        "restorative_break_count": restorative_break_count,
        "total_break_minutes": round(break_seconds / 60, 1),
        "last_break_ended_at": last_break_ended_at.isoformat() if last_break_ended_at else None,
        "is_driving": driving_started_at is not None and shift_ended_at is None,
        "trip_active": active_trip is not None,
        "on_break": break_started_at is not None and shift_ended_at is None,
        "break_started_at": break_started_at.isoformat() if break_started_at else None,
        "updated_at": updated_at.isoformat() if updated_at else None,
    }


def get_fatigue_summary() -> dict:
    now = _now()
    drivers = list(Driver.objects.order_by("name").only("driver_id", "name", "status"))
    summaries = []
    for driver in drivers:
        session = DriverFatigue.objects(driver_id=driver.driver_id).order_by("-shift_started_at").first()
        active_trip = _active_trip(driver.driver_id)
        if (
            session
            and session.shift_ended_at
            and active_trip
            and active_trip.started_at
            and _utc(active_trip.started_at) > _utc(session.shift_ended_at)
        ):
            session = None
        summaries.append(_driver_summary(driver, session, now))
    summaries.sort(key=lambda item: (item["fatigue_score"] is not None, item["fatigue_score"] or -1), reverse=True)
    reported = [item for item in summaries if item["data_reported"]]
    active = [item for item in reported if item["shift_active"]]
    return {
        "drivers": summaries,
        "summary": {
            "driver_count": len(summaries),
            "tracked_count": len(reported),
            "active_count": len(active),
            "not_reported_count": len(summaries) - len(reported),
            "high_count": sum(item["fatigue_level"] == "HIGH" for item in active),
            "medium_count": sum(item["fatigue_level"] == "MEDIUM" for item in active),
            "low_count": sum(item["fatigue_level"] == "LOW" for item in active),
        },
    }

