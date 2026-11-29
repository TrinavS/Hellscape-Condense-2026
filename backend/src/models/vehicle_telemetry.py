import uuid
from datetime import datetime, timezone
from mongoengine import (
    Document, StringField, FloatField,
    DateTimeField, IntField, BooleanField,
    EmbeddedDocument, EmbeddedDocumentField,
    EmbeddedDocumentListField
)

### The data here will arrive from Kafka

def utcnow():
    return datetime.now(timezone.utc)


class BreakRecord(EmbeddedDocument):
    started_at = DateTimeField(required=True)
    ended_at = DateTimeField()
    duration_minutes = IntField(default=0)


class VehicleTelemetry(Document):
    meta = {
        "collection": "vehicle_telemetry",
        "indexes": ["vehicle_id", "driver_id"]
    }

    telemetry_id = StringField(
        primary_key=True,
        default=lambda: str(uuid.uuid4())
    )

    vehicle_id = StringField(required=True, unique=True)
    driver_id = StringField()

    latitude = FloatField()
    longitude = FloatField()
    speed_kph = FloatField(min_value=0)
    moving = BooleanField()
    vehicle_status = StringField(choices=("AVAILABLE", "ON_TRIP", "ON_DELIVERY", "MAINTENANCE"))

    energy_percentage = FloatField(min_value=0, max_value=100)

    mileage = FloatField(min_value=0)

    shift_started_at = DateTimeField()

    breaks = EmbeddedDocumentListField(BreakRecord)

    sos_active = BooleanField(default=False)
    sos_reason = StringField(
        choices=("MANUAL", "ACCIDENT", "LOW_FUEL", "LOW_BATTERY")
    )
    sos_triggered_at = DateTimeField()

    updated_at = DateTimeField(default=utcnow)

    def save(self, *args, **kwargs):
        self.updated_at = utcnow()
        return super().save(*args, **kwargs)

