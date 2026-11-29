import datetime as dt
from mongoengine import DateTimeField, Document, FloatField, StringField


STATUSES = ("RECEIVED", "PLANNED", "ASSIGNED", "ACTIVE", "COMPLETED", "BLOCKED")


def _now():
    return dt.datetime.now(dt.timezone.utc)


class DispatchRequest(Document):
    meta = {"collection": "dispatch_requests", "indexes": ["status", "created_at"]}

    request_id = StringField(primary_key=True, max_length=100)
    weight = FloatField(required=True, min_value=0)
    pickup_lat = FloatField(required=True, min_value=-90, max_value=90)
    pickup_lon = FloatField(required=True, min_value=-180, max_value=180)
    drop_lat = FloatField(required=True, min_value=-90, max_value=90)
    drop_lon = FloatField(required=True, min_value=-180, max_value=180)
    pickup_label = StringField()
    drop_label = StringField()
    priority = StringField(default="MEDIUM")
    status = StringField(choices=STATUSES, default="RECEIVED")
    reason = StringField()
    trip_id = StringField()
    vehicle_id = StringField()
    driver_id = StringField()
    created_at = DateTimeField(default=_now)
    updated_at = DateTimeField(default=_now)

    def to_dict(self):
        return {
            "request_id": self.request_id, "weight": self.weight,
            "pickup": {"lat": self.pickup_lat, "lon": self.pickup_lon},
            "drop": {"lat": self.drop_lat, "lon": self.drop_lon},
            "pickup_label": self.pickup_label, "drop_label": self.drop_label,
            "priority": self.priority, "status": self.status,
            "reason": self.reason, "trip_id": self.trip_id,
            "vehicle_id": self.vehicle_id, "driver_id": self.driver_id,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
