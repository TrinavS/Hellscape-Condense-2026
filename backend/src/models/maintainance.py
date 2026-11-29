import uuid
from datetime import datetime, timezone

from mongoengine import (
    DateTimeField,
    Document,
    UUIDField,
    StringField,
)

MAINTENANCE_TYPES = (
    "ROUTINE",
    "REPAIR",
    "INSPECTION",
    "EMERGENCY",
)

STATUSES = (
    "SCHEDULED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
)


def _utcnow():
    return datetime.now(timezone.utc)


class Maintenance(Document):
    meta = {
        "collection": "maintenance",
        "indexes": ["vehicle_id", "status"],
    }

    maintenance_id = UUIDField(primary_key=True, default=uuid.uuid4)
    vehicle_id = UUIDField(required=True)

    maintenance_type = StringField(
        required=True,
        choices=MAINTENANCE_TYPES,
    )

    description = StringField(required=True)

    status = StringField(
        required=True,
        choices=STATUSES,
        default="SCHEDULED",
    )

    scheduled_date = DateTimeField()

    created_at = DateTimeField(default=_utcnow)
    updated_at = DateTimeField(default=_utcnow)

    def save(self, *args, **kwargs):
        self.updated_at = _utcnow()
        return super().save(*args, **kwargs)

    def to_dict(self):
        return {
            "maintenance_id": str(self.maintenance_id),
            "vehicle_id": str(self.vehicle_id),
            "maintenance_type": self.maintenance_type,
            "description": self.description,
            "status": self.status,
            "scheduled_date": self.scheduled_date.isoformat() if self.scheduled_date else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __str__(self):
        return f"{self.maintenance_type} - {self.vehicle_id}"
