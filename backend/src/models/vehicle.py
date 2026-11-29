import uuid
from datetime import datetime, timezone

from mongoengine import (
    DateTimeField,
    Document,
    IntField,
    StringField,
    UUIDField,
    PointField
)

FUEL_TYPES = ("DIESEL", "PETROL", "EV", "CNG")
STATUSES = ("MAINTENANCE", "AVAILABLE", "ON_DELIVERY", "ON_TRIP")
LICENSE_TYPES = ("LMV", "HMV", "TRANS", "MCWG")


def _utcnow():
    return datetime.now(timezone.utc)


class Vehicle(Document):
    meta = {
        "collection": "vehicle",
        "indexes": ["vehicle_model"],
    }

    vehicle_id = UUIDField(primary_key=True, default=uuid.uuid4)
    vehicle_model = StringField(max_length=255, required=True, unique=True)
    registration_id = StringField(max_length=64, unique=True, sparse=True)
    max_capacity = IntField(required=True, min_value=0)
    status = StringField(required=True, choices=STATUSES)
    fuel_type = StringField(required=True, choices=FUEL_TYPES)
    required_license_type = StringField(required=True, choices=LICENSE_TYPES, default="HMV")
    location = PointField()
    current_load = IntField(default=0, min_value=0)
    free_capacity = IntField()

    created_at = DateTimeField(default=_utcnow)
    updated_at = DateTimeField(default=_utcnow)

    def save(self, *args, **kwargs):
        self.updated_at = _utcnow()
        self.free_capacity = self.max_capacity - self.current_load
        return super().save(*args, **kwargs)

    def to_dict(self):
        loc = self.location
        loc_out = None
        if loc:
            if isinstance(loc, dict):
                coords = loc.get("coordinates")
            else:  # a bare [lon, lat] list or tuple, if you assigned one directly
                coords = loc
            if coords and len(coords) == 2:
                lon, lat = coords
                loc_out = {"lat": lat, "lon": lon}
        return {
            "vehicle_id": str(self.vehicle_id),
            "vehicle_model": self.vehicle_model,
            "registration_id": self.registration_id,
            "max_capacity": self.max_capacity,
            "status": self.status,
            "fuel_type": self.fuel_type,
            "required_license_type": self.required_license_type or "HMV",
            "location": loc_out,
            "current_load": self.current_load,
            "free_capacity": self.free_capacity,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None
        }

    def __str__(self):
        return f"{self.vehicle_model} ({self.vehicle_id})"
