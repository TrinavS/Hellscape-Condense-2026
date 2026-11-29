import uuid
from datetime import datetime, timezone

from mongoengine import (
    DateTimeField,
    Document,
    EmbeddedDocument,
    EmbeddedDocumentListField,
    FloatField,
    IntField,
    UUIDField,
)


def utcnow():
    return datetime.now(timezone.utc)


class DriverBreak(EmbeddedDocument):
    started_at = DateTimeField(required=True)
    ended_at = DateTimeField()
    duration_seconds = IntField(default=0, min_value=0)


class DriverFatigue(Document):
    """One driver shift and its measured driving and break intervals."""

    meta = {
        "collection": "driver_fatigue",
        "indexes": ["driver_id", "shift_ended_at", "-shift_started_at"],
    }

    fatigue_id = UUIDField(primary_key=True, default=uuid.uuid4)
    driver_id = UUIDField(required=True)
    shift_started_at = DateTimeField(required=True)
    shift_ended_at = DateTimeField()
    driving_started_at = DateTimeField()
    break_started_at = DateTimeField()
    total_drive_seconds = FloatField(default=0, min_value=0)
    continuous_drive_seconds = FloatField(default=0, min_value=0)
    breaks = EmbeddedDocumentListField(DriverBreak)
    updated_at = DateTimeField(default=utcnow)

    def save(self, *args, **kwargs):
        self.updated_at = utcnow()
        return super().save(*args, **kwargs)

