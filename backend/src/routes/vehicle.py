from flask import Blueprint, request
from uuid import UUID
from mongoengine.errors import NotUniqueError

from ..utils.permissions import role_required

from ..models.vehicle import Vehicle
from ..models.vehicle_telemetry import VehicleTelemetry
from ..services.ors_service import geocode_place, ORSError

vehicle_bp = Blueprint("vehicle", __name__, url_prefix="/api/vehicle")

def _location_from(data):
    lat, lon = data.get("lat"), data.get("lon")
    if lat is None and lon is None:
        return None
    lat, lon = float(lat), float(lon)  # raises on missing/non-numeric
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("lat must be in -90..90 and lon in -180..180")
    return [lon, lat]  # GeoJSON is longitude first

@vehicle_bp.post("/add")
@role_required("ADMIN", "MANAGER")
def add_vehicle():
    data = request.get_json()
    if not data: return {"status": "failed"}, 400
    model = data.get("vehicle_model")
    registration_id = str(data.get("registration_id") or "").strip().upper()
    max_capacity = data.get("max_capacity")
    status = data.get("status")
    fuel_type = data.get("fuel_type")
    required_license_type = str(data.get("required_license_type") or "HMV").upper()

    if not model: return {"status": "No Model"}, 400
    if not registration_id: return {"status": "No registration ID"}, 400
    if len(registration_id) > 64: return {"status": "Registration ID must be 64 characters or fewer"}, 400
    if not max_capacity: return {"status": "No max capacity"}, 400
    if not status: return {"status": "No status"}, 400
    if not fuel_type: return {"status": "No fuel type"}, 400

    if Vehicle.objects(registration_id=registration_id).first():
        return {"status": "failed", "message": "A vehicle with this registration ID already exists"}, 409

    try:
        place = str(data.get("place") or "").strip()
        location_label = None
        if place:
            try:
                resolved = geocode_place(place)
            except ORSError as e:
                return {"status": "failed", "message": str(e)}, 502
            location = [resolved["lon"], resolved["lat"]]
            location_label = resolved["label"]
        else:
            location = _location_from(data)
        if not location: return {"status": "No location"}, 400
        dataset = Vehicle(
            vehicle_model=model,
            registration_id=registration_id,
            max_capacity=max_capacity,
            status=status,
            fuel_type=fuel_type,
            required_license_type=required_license_type,
            location=location
        )

        dataset.save()
        if dataset.status == "AVAILABLE":
            from ..services.dispatch_service import enqueue_dispatch
            enqueue_dispatch()

        return {
            "status": "success",
            "vehicle_id": str(dataset.vehicle_id),
            "registration_id": dataset.registration_id,
            "location": {"lat": location[1], "lon": location[0]},
            "location_label": location_label,
            "message": "Gaadi added"
        }, 200

    except NotUniqueError:
        return {
            "status": "failed",
            "message": "A vehicle with this registration ID or model already exists"
        }, 409
    except Exception as e:
        return{
            "status": "failed",
            "message": str(e)
        }, 500

@vehicle_bp.get("/")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def get_vehicles():
    prefix = request.args.get("prefix", "")
    status = request.args.get("status")
    limit = request.args.get("limit", 20, type=int)

    limit = max(1, min(limit, 100))

    filters = {
        "vehicle_model__istartswith": prefix
    }

    if status:
        filters["status"] = status.upper()

    vehicles = Vehicle.objects(**filters).limit(limit)

    return {
        "vehicles": {
            str(vehicle.vehicle_id): {
                **vehicle.to_dict(),
                "telemetry": (lambda item: {
                    "moving": item.moving,
                    "speed_kph": item.speed_kph,
                    "energy_percentage": item.energy_percentage,
                    "vehicle_status": item.vehicle_status,
                    "updated_at": item.updated_at.isoformat() if item.updated_at else None,
                } if item else None)(VehicleTelemetry.objects(vehicle_id=str(vehicle.vehicle_id)).first()),
            }
            for vehicle in vehicles
        }
    }, 200

@vehicle_bp.delete("/<vehicle_id>")
@role_required("ADMIN", "MANAGER")
def delete_vehicle(vehicle_id):
    try:
        vehicle_id = UUID(vehicle_id)
        vehicle = Vehicle.objects(vehicle_id=vehicle_id).first()

        if not vehicle:
            return {
                "status": "failed",
                "message": "Vehicle not found"
            }, 404

        vehicle.delete()

        return {
            "status": "success",
            "message": "Vehicle deleted"
        }, 200

    except ValueError:
        return {
            "status": "failed",
            "message": "Invalid vehicle ID"
        }, 400
