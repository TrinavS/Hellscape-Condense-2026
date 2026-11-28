import uuid
from datetime import datetime, timezone

from mongoengine import (
    Document, UUIDField, StringField,
    FloatField, DateTimeField
)


def _utcnow():
    return datetime.now(timezone.utc)


class FuelLog(Document):
    meta = {
        "collection": "fuel_logs",
        "indexes": ["vehicle_id", "-filled_at"]
    }

    log_id = UUIDField(primary_key=True, default=uuid.uuid4)
    vehicle_id = StringField(required=True)
    fuel_type = StringField(required=True)
    quantity = FloatField(required=True, min_value=0)
    unit = StringField(required=True)
    amount_paid = FloatField(required=True, min_value=0)
    price_per_unit = FloatField(required=True, min_value=0)
    odometer_km = FloatField(min_value=0)
    filled_at = DateTimeField(default=_utcnow)
    created_at = DateTimeField(default=_utcnow)

    def to_dict(self):
        return {
            "log_id": str(self.log_id),
            "vehicle_id": self.vehicle_id,
            "fuel_type": self.fuel_type,
            "quantity": self.quantity,
            "unit": self.unit,
            "amount_paid": self.amount_paid,
            "price_per_unit": self.price_per_unit,
            "odometer_km": self.odometer_km,
            "filled_at": self.filled_at.isoformat()
        }
    