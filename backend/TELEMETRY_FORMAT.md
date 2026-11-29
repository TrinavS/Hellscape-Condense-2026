# Kafka telemetry and input messages

Set `KAFKA_MESSAGE_HANDLER` only when replacing the built-in fleet event handler. The built-in handler accepts JSON values for telemetry and dispatch requests. Unknown/non-JSON messages are logged and ignored.

## Vehicle telemetry

The simulation publishes one value per vehicle update to `SIMULATION_KAFKA_TOPIC` (default `vehicle.telemetry`). Configure the backend consumer's `KAFKA_TOPICS` to include that topic. The simulation's `POST /api/telemetry` HTTP ingress accepts `{ "events": [ ...five vehicle events... ] }`, then publishes five separate Kafka values, one per vehicle. Coordinates use decimal WGS84 latitude/longitude; `lon` is longitude. `vehicle_id` must identify a vehicle already registered in the backend.

```json
{
  "schema_version": 1,
  "event_type": "vehicle.telemetry",
  "vehicle_id": "<registered vehicle UUID>",
  "location": { "lat": 19.076, "lon": 72.8777 },
  "status": "ON_TRIP",
  "moving": true,
  "speed_kph": 42.0
}
```

Required fields are `schema_version`, `event_type`, `vehicle_id`, `location`, `status`, `moving`, and `speed_kph`. `location` requires finite `lat` and `lon` values within WGS84 bounds. The Kafka message key is the vehicle UUID, preserving per-vehicle ordering. Optional fields are `driver_id`, `energy_percentage` (0–100), `trip_id`, and `trip_status`. Allowed vehicle statuses are `AVAILABLE`, `ON_TRIP`, `ON_DELIVERY`, and `MAINTENANCE`. Explicit `AVAILABLE` status wakes automatic dispatch. `trip_status` may be `ACTIVE` or `COMPLETED`; completion updates trip lifecycle and releases reserved capacity/driver. Unknown vehicle IDs are ignored.

The simulation reads five existing UUIDs from `SIMULATION_VEHICLE_IDS`; they should belong to dedicated test vehicles because telemetry updates each vehicle's saved location and status. It emits `ON_TRIP` events and reports `moving: false` and zero speed at the destination. The simulation does not send trip lifecycle fields unless a saved trip is explicitly associated.

## Incoming dispatch request

```json
{
  "schema_version": 1,
  "event_type": "dispatch.request",
  "request": {
    "request_id": "order-123",
    "weight": 1200,
    "pickup": { "place": "Indiranagar, Bengaluru" },
    "drop": { "place": "Chennai Central" },
    "priority": "HIGH"
  }
}
```

Requests are collected during `DISPATCH_BATCH_WINDOW_SECONDS` (default 2 seconds), then assigned together. Place-name endpoints are geocoded by ORS before dispatch. Kafka requests may use the same `place` fields or decimal-coordinate objects. HTTP ingestion is available at authenticated `POST /api/trip/requests` with the request object directly or `{ "requests": [...] }`.
