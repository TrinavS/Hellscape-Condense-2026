import datetime as dt
from uuid import UUID

from flask import Blueprint, request, jsonify

from ..models.vehicle import Vehicle
from ..models.fuel_log import FuelLog
from ..utils.permissions import role_required

costing_bp = Blueprint("costing", __name__, url_prefix="/api/costing")

UNITS = {
    "DIESEL": "L",
    "PETROL": "L",
    "CNG": "kg",
    "EV": "kWh"
}


@costing_bp.post("/fuel-logs")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT")
def add_fuel_log():
    data = request.get_json(silent=True) or {}

    try:
        vehicle_id = UUID(data.get("vehicle_id", ""))
        quantity = float(data.get("quantity"))
        amount_paid = float(data.get("amount_paid"))

        odometer = data.get("odometer_km")
        odometer = float(odometer) if odometer is not None else None

        if quantity <= 0 or amount_paid <= 0:
            raise ValueError()

        if odometer is not None and odometer < 0:
            raise ValueError()

    except (ValueError, TypeError):
        return jsonify({
            "status": "failed",
            "message": "Invalid vehicle ID, quantity, amount or odometer"
        }), 400

    vehicle = Vehicle.objects(vehicle_id=vehicle_id).first()

    if not vehicle:
        return jsonify({
            "status": "failed",
            "message": "Vehicle not found"
        }), 404

    fuel_type = vehicle.fuel_type

    if fuel_type not in UNITS:
        return jsonify({
            "status": "failed",
            "message": "Unsupported fuel type"
        }), 400

    price_per_unit = round(amount_paid / quantity, 2)

    filled_at = dt.datetime.now(dt.timezone.utc)

    if data.get("filled_at"):
        try:
            filled_at = dt.datetime.fromisoformat(
                data["filled_at"].replace("Z", "+00:00")
            )

            if filled_at.tzinfo is None:
                filled_at = filled_at.replace(
                    tzinfo=dt.timezone.utc
                )
            else:
                filled_at = filled_at.astimezone(
                    dt.timezone.utc
                )

        except ValueError:
            return jsonify({
                "message": "Invalid filled_at date"
            }), 400

    log = FuelLog(
        vehicle_id=str(vehicle_id),
        fuel_type=fuel_type,
        quantity=quantity,
        unit=UNITS[fuel_type],
        amount_paid=amount_paid,
        price_per_unit=price_per_unit,
        odometer_km=odometer,
        filled_at=filled_at
    )

    log.save()

    return jsonify({
        "status": "success",
        "message": "Fuel record added",
        "record": log.to_dict()
    }), 201

@costing_bp.get("/fuel-logs")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def get_fuel_logs():
    period = request.args.get("period", 30, type=int)
    vehicle_id = request.args.get("vehicle_id")

    if period not in (7, 30, 90, 365):
        return jsonify({
            "message": "Period must be 7, 30, 90 or 365 days"
        }), 400

    start = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=period)

    filters = {
        "filled_at__gte": start
    }

    if vehicle_id:
        try:
            vehicle_id = str(UUID(vehicle_id))
        except ValueError:
            return jsonify({"message": "Invalid vehicle ID"}), 400

        filters["vehicle_id"] = vehicle_id

    logs = FuelLog.objects(**filters).order_by("-filled_at")

    records = [log.to_dict() for log in logs]

    return jsonify({
        "count": len(records),
        "total_quantity": round(sum(x["quantity"] for x in records), 2),
        "total_spent": round(sum(x["amount_paid"] for x in records), 2),
        "records": records
    }), 200

@costing_bp.delete("/fuel-logs/<log_id>")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT")
def delete_fuel_log(log_id):
    try:
        log = FuelLog.objects(log_id=UUID(log_id)).first()
    except ValueError:
        return jsonify({"message": "Invalid log ID"}), 400

    if not log:
        return jsonify({"message": "Fuel record not found"}), 404

    log.delete()

    return jsonify({
        "status": "success",
        "message": "Fuel record deleted"
    }), 200