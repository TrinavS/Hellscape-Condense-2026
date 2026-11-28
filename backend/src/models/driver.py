import uuid
from datetime import datetime, timezone

from mongoengine import (
    DateTimeField,
    Document,
    IntField,
    StringField,
    UUIDField,
)

LICENSE_TYPES = ("LMV", "HMV", "TRANS", "MCWG")
STATUSES = ("ON_TRIP", "SUSPENDED", "AVAILABLE", "ON_LEAVE")


def _utcnow():
    return datetime.now(timezone.utc)


class Driver(Document):
    meta = {
        "collection": "driver",
        "indexes": ["license"],
    }

    driver_id = UUIDField(primary_key=True, default=uuid.uuid4)
    name = StringField(max_length=255, required=True)
    contact = StringField(max_length=20, required=True)
    license = StringField(max_length=50, required=True, unique=True)
    license_type = StringField(required=True, choices=LICENSE_TYPES)
    experience_years = IntField(required=True, min_value=0)
    status = StringField(required=True, choices=STATUSES, default="AVAILABLE")
    created_at = DateTimeField(default=_utcnow)
    updated_at = DateTimeField(default=_utcnow)

    def save(self, *args, **kwargs):
        self.updated_at = _utcnow()
        return super().save(*args, **kwargs)

    def to_dict(self):
        return {
            "driver_id": str(self.driver_id),
            "name": self.name,
            "contact": self.contact,
            "license": self.license,
            "license_type": self.license_type,
            "experience_years": self.experience_years,
            "status": self.status,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }

    def __str__(self):
        return f"{self.name} ({self.driver_id})"
