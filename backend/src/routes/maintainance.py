from flask import Blueprint, request

from datetime import datetime, timezone
from uuid import UUID

from ..models.maintainance import Maintenance
from ..models.vehicle import Vehicle

from ..utils.permissions import role_required

maintenance_bp = Blueprint("maintainanc", __name__, url_prefix="/api/maintainance")

@maintenance_bp.get("/")
@role_required("ADMIN", "MANAGER", "HR")
def get_maintainance_records():
    status = request.args.get("status")
    limit = request.args.get("limit", 20, type=int)
    vehicle_model = request.args.get("vehicle_model")

    limit = max(1, min(limit, 100))

    filters = {}

    if status:
        filters["status"] = status.upper()

    if vehicle_model:
        matching_vehicles = Vehicle.objects(
            vehicle_model__icontains=vehicle_model.strip()
        ).only("vehicle_id")

        filters["vehicle_id__in"] = [
            vehicle.vehicle_id for vehicle in matching_vehicles
        ]

    records = Maintenance.objects(**filters).order_by("scheduled_date", "-created_at").limit(limit)

    return {
        "maintenance_records": {
            str(record.maintenance_id): {
                **record.to_dict(),
                "vehicle": (vehicle.to_dict() if (vehicle := Vehicle.objects(vehicle_id=record.vehicle_id).first()) else None)
            }
            for record in records
        }
    }, 200

@maintenance_bp.post("/add")
@role_required("ADMIN", "MANAGER", "HR")
def add_maintenance():
    data = request.get_json()
    if not data: return {"status": "failed"}, 400

    vehicle_id = data.get("vehicle_id")
    maintenance_type = data.get("maintenance_type")
    description = data.get("description")
    scheduled_date = data.get("scheduled_date")

    if not vehicle_id: return {"status": "No vehicle ID"}, 400
    if not maintenance_type: return {"status": "No maintenance type"}, 400
    if not description: return {"status": "No description"}, 400
    if not scheduled_date: return {"status": "No scheduled date"}, 400

    try:
        vehicle = Vehicle.objects(vehicle_id=vehicle_id).first()
        if not vehicle: return {"status": "Vehicle not found"}, 404

        dataset = Maintenance(
            vehicle_id=vehicle.vehicle_id,
            maintenance_type=maintenance_type.upper(),
            description=description,
            scheduled_date=datetime.fromisoformat(scheduled_date.replace("Z", "+00:00")),
            status=str(data.get("status") or "SCHEDULED").upper()
        )

        dataset.save()
        if dataset.status == "IN_PROGRESS":
            vehicle.update(set__status="MAINTENANCE")

        return {
            "status": "success",
            "maintenance_id": str(dataset.maintenance_id),
            "message": "Maintenance record added"
        }, 200

    except Exception as e:
        return {
            "status": "failed",
            "message": str(e)
        }, 500


@maintenance_bp.route("/<maintenance_id>/status", methods=["PATCH", "POST"])
@role_required("ADMIN", "MANAGER", "HR")
def update_maintenance_status(maintenance_id):
    data = request.get_json(silent=True) or {}
    status = str(data.get("status") or "").upper()
    if status not in {"SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"}:
        return {"status": "failed", "message": "Invalid maintenance status"}, 400
    try:
        record = Maintenance.objects(maintenance_id=UUID(maintenance_id)).first()
    except ValueError:
        return {"status": "failed", "message": "Invalid maintenance ID"}, 400
    if not record:
        return {"status": "failed", "message": "Maintenance record not found"}, 404
    record.status = status
    record.save()
    vehicle = Vehicle.objects(vehicle_id=record.vehicle_id).first()
    if vehicle:
        if status == "IN_PROGRESS":
            vehicle.status = "MAINTENANCE"
            vehicle.save()
        elif status in {"COMPLETED", "CANCELLED"} and vehicle.status == "MAINTENANCE" and not Maintenance.objects(vehicle_id=record.vehicle_id, status="IN_PROGRESS").count():
            vehicle.status = "AVAILABLE"
            vehicle.save()
            from ..services.dispatch_service import enqueue_dispatch
            enqueue_dispatch()
    return {"status": "success", "record": record.to_dict()}, 200

