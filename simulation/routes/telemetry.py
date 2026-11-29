from flask import Blueprint, jsonify, request

from ..services.telemetry_producer import (
    SimulationSettings,
    VehicleTelemetryProducer,
    validate_telemetry_event,
)

telemetry_bp = Blueprint("telemetry", __name__, url_prefix="/api")
telemetry_producer = VehicleTelemetryProducer()


@telemetry_bp.get("/simulation/config")
def simulation_config():
    return jsonify(SimulationSettings.from_env().public_dict()), 200


@telemetry_bp.post("/telemetry")
def publish_telemetry():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not isinstance(payload.get("events"), list):
        return jsonify({"error": 'JSON body must be an object with an "events" array.'}), 400

    settings = SimulationSettings.from_env()
    if settings.publish_error:
        return jsonify({"error": settings.publish_error}), 503

    try:
        events = [validate_telemetry_event(event, settings) for event in payload["events"]]
        if len(events) != 5 or {event["vehicle_id"] for event in events} != set(settings.vehicle_ids):
            raise ValueError("Each snapshot must include exactly one event for all five configured vehicles.")
        telemetry_producer.publish_events(events, settings)
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except Exception as error:
        return jsonify({"error": f"Kafka publish failed: {error}"}), 503

    return jsonify({"published": len(events), "topic": settings.topic}), 200

