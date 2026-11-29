# Kafka input messages

Set `KAFKA_MESSAGE_HANDLER` only when replacing the built-in fleet event handler. The built-in handler accepts JSON values for telemetry and dispatch requests. Unknown/non-JSON messages are logged and ignored.

## Vehicle telemetry

Send one value per vehicle update. Coordinates use decimal WGS84 latitude/longitude; `lon` is longitude. `vehicle_id` must identify a vehicle already registered in the backend.

```json
{
  "schema_version": 1,
  "event_type": "vehicle.telemetry",
  "vehicle_id": "<registered vehicle UUID>",
  "location": { "lat": 12.9716, "lon": 77.5946 },
  "status": "ON_TRIP",
  "moving": true,
  "speed_kph": 32.5,
  "driver_id": "<driver ID>",
  "energy_percentage": 82.0,
  "trip_id": "<optional saved trip UUID>",
  "trip_status": "ACTIVE"
}
```

Allowed vehicle statuses: `AVAILABLE`, `ON_TRIP`, `ON_DELIVERY`, `MAINTENANCE`. Explicit `AVAILABLE` status wakes automatic dispatch. `trip_status` may be `ACTIVE` or `COMPLETED`; completion updates trip lifecycle and releases reserved capacity/driver. Unknown vehicle IDs are ignored.

## Incoming dispatch request

```json
{
  "schema_version": 1,
  "event_type": "dispatch.request",
  "request": {
    "request_id": "order-123",
    "weight": 1200,
    "pickup": { "lat": 12.9716, "lon": 77.5946 },
    "drop": { "lat": 13.0827, "lon": 80.2707 },
    "priority": "HIGH"
  }
}
```

Requests are collected during `DISPATCH_BATCH_WINDOW_SECONDS` (default 2 seconds), then assigned together. HTTP ingestion is available at authenticated `POST /api/trip/requests` with the request object directly or `{ "requests": [...] }`.
