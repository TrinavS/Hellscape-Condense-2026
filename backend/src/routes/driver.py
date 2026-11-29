from flask import Blueprint, request
from uuid import UUID

from ..utils.permissions import role_required

from ..models.driver import Driver

driver_bp = Blueprint("driver", __name__, url_prefix="/api/drivers")

@driver_bp.post("/add")
@role_required("ADMIN", "MANAGER", "HR")
def add_driver():
    data = request.get_json()

    name = data.get("name")
    contact = data.get("contact")
    license = data.get("license")
    license_type = data.get("license_type")
    experience_years = data.get("experience_years")
    status = data.get("status")

    if not name: return {"status": "no name"}, 200
    if not contact: return {"status": "no contact"}, 200
    if not license: return {"status": "no license"}, 200
    if not license_type: return {"status": "no license_type"}, 200
    if experience_years is None: return {"status": "no experience_years"}, 200
    if not status: return {"status": "no status"}, 200

    try:
        dataset = Driver(
            name = name,
            contact = contact,
            license = license,
            license_type = license_type,
            experience_years = experience_years,
            status = status
        )
        dataset.save()
        if dataset.status == "AVAILABLE":
            from ..services.dispatch_service import enqueue_dispatch
            enqueue_dispatch()

        return {
            "status": "success",
            "driver Id" : str(dataset.driver_id),
            "message" : "driver added"
        }, 200

    except Exception as e:
        return {"status": "failed", "message": str(e)}, 500

@driver_bp.get("/")
@role_required("ADMIN", "MANAGER", "HR", "ACCOUNTANT")
def get_drivers():
    prefix = request.args.get("prefix", "")
    status = request.args.get("status")
    limit = request.args.get("limit", 20, type=int)
    license_type = request.args.get("license_type")

    limit = max(1, min(limit, 100))

    filters = {
        "name__istartswith": prefix
    }

    if status:
        filters["status"] = status.upper()

    if license_type:
        filters["license_type"] = license_type.upper()

    drivers = Driver.objects(**filters).limit(limit)

    return {
        "drivers": {
            str(driver.driver_id): driver.to_dict()
            for driver in drivers
        }
    }, 200

@driver_bp.delete("/<driver_id>")
@role_required("ADMIN", "MANAGER", "HR")
def delete_vehicle(driver_id):
    try:
        driver_id = UUID(driver_id)
        driver = Driver.objects(driver_id=driver_id).first()

        if not driver:
            return {
                "status": "failed",
                "message": "Driver not found"
            }, 404

        driver.delete()

        return {
            "status": "success",
            "message": "Driver deleted"
        }, 200

    except ValueError:
        return {
            "status": "failed",
            "message": "Invalid vehicle ID"
        }, 400
