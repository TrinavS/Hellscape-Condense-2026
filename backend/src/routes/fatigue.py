from uuid import UUID

from flask import Blueprint

from ..models.driver import Driver
from ..services.fatigue_service import (
    FatigueStateError,
    end_break,
    end_shift,
    get_fatigue_summary,
    start_break,
)
from ..utils.permissions import role_required

fatigue_bp = Blueprint("fatigue", __name__, url_prefix="/api/fatigue")


@fatigue_bp.get("/")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def fatigue_overview():
    return get_fatigue_summary(), 200


def _driver_or_error(driver_id):
    try:
        normalized = UUID(driver_id)
    except (TypeError, ValueError, AttributeError):
        return None, ({"status": "failed", "message": "Invalid driver ID"}, 400)
    driver = Driver.objects(driver_id=normalized).first()
    if not driver:
        return None, ({"status": "failed", "message": "Driver not found"}, 404)
    return str(normalized), None


def _run_action(driver_id, action):
    normalized, error = _driver_or_error(driver_id)
    if error:
        return error
    try:
        return {"status": "success", "driver": action(normalized)}, 200
    except FatigueStateError as exc:
        return {"status": "failed", "message": str(exc)}, 409


@fatigue_bp.post("/<driver_id>/break/start")
@role_required("ADMIN", "MANAGER", "HR")
def start_driver_break(driver_id):
    return _run_action(driver_id, start_break)


@fatigue_bp.post("/<driver_id>/break/end")
@role_required("ADMIN", "MANAGER", "HR")
def end_driver_break(driver_id):
    return _run_action(driver_id, end_break)


@fatigue_bp.post("/<driver_id>/shift/end")
@role_required("ADMIN", "MANAGER", "HR")
def end_driver_shift(driver_id):
    return _run_action(driver_id, end_shift)
