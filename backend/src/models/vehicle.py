import uuid
from datetime import datetime, timezone

from mongoengine import (
    DateTimeField,
    Document,
    IntField,
    StringField,
    UUIDField,
)

FUEL_TYPES = ("DIESEL", "PETROL", "EV", "CNG")
STATUSES = ("MAINTENANCE", "AVAILABLE", "ON_DELIVERY")


def _utcnow():
    return datetime.now(timezone.utc)


class Vehicle(Document):
    meta = {
        "collection": "vehicle",
        "indexes": ["vehicle_model"],
    }

    vehicle_id = UUIDField(primary_key=True, default=uuid.uuid4)
    vehicle_model = StringField(max_length=255, required=True, unique=True)
    max_capacity = IntField(required=True, min_value=0)
    status = StringField(required=True, choices=STATUSES)
    fuel_type = StringField(required=True, choices=FUEL_TYPES)

    def save(self, *args, **kwargs):
        self.updated_at = _utcnow()
        return super().save(*args, **kwargs)

    def to_dict(self):
        return {
            "vehicle_id": str(self.vehicle_id),
            "vehicle_model": self.vehicle_model,
            "max_capacity": self.max_capacity,
            "status": self.status,
            "fuel_type": self.fuel_type,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }

    def __str__(self):
        return f"{self.vehicle_model} ({self.vehicle_id})"
