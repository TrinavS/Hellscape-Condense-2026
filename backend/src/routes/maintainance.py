from flask import Blueprint, request

from datetime import datetime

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

    records = Maintenance.objects(**filters).limit(limit)

    return {
        "maintenance_records": {
            str(record.maintenance_id): {
                **record.to_dict(),
                "vehicle": (
                    Vehicle.objects(vehicle_id=record.vehicle_id).first().to_dict()
                    if Vehicle.objects(vehicle_id=record.vehicle_id).first()
                    else None
                )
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
            scheduled_date=datetime.fromisoformat(scheduled_date),
            status=str(data.get("status") or "SCHEDULED").upper()
        )

        dataset.save()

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
    