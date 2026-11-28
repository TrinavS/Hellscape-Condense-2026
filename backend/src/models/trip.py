import uuid
from mongoengine import (
    Document,
    StringField,
    UUIDField,
    MapField,
    ValidationError
)

TRIP_STATUS=['completed','ongoing', 'draft']

def build_route(source, destinations):
    """
    Build {"source": ..., "dest01": ..., "dest02": ...} from an ordered list.
    Zero-padding width adapts to the count: 9 stops -> dest1..dest9 as dest01..dest09,
    100+ stops -> dest001...
    """
    source = (source or "").strip()
    if not source:
        raise ValidationError("source is required")

    stops = [str(d).strip() for d in (destinations or []) if str(d or "").strip()]
    if not stops:
        raise ValidationError("at least one destination is required")

    width = max(2, len(str(len(stops))))
    route = {"source": source}
    for i, stop in enumerate(stops, start=1):
        route[f"dest{i:0{width}d}"] = stop
    return route


def _dest_sort_key(key):
    # "dest10" -> 10, "dest2" -> 2, anything without a number goes last
    m = re.search(r"(\d+)$", key)
    return int(m.group(1)) if m else float("inf")


def normalize_route(raw):
    """
    Accept a route dict in any shape the frontend might send
    (dest1, dest01, dest_3, misordered keys, gaps) and return a clean route.
    """
    if not isinstance(raw, dict):
        raise ValidationError("route must be an object")

    source = raw.get("source")
    other_keys = sorted(
        (k for k in raw if k != "source"),
        key=_dest_sort_key,
    )
    destinations = [raw[k] for k in other_keys]
    return build_route(source, destinations)


class Trip(Document):
    trip_id=UUIDField(primary_field=True, default=uuid.uuid4)
    vehicle_id=StringField(max_length=225, required=True)
    driver_id=StringField(max_length=225, required=True)
    status=StringField(required=True, choices=TRIP_STATUS)
    route=MapField(StringField(max_length=255), required=True)

    def clean(self):
        self.route=normalize_route(dict(self.route))
