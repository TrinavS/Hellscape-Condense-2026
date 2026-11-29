"""Kafka producer and v1 event validation for the fleet simulation.

Kafka settings use the same KAFKA_* environment variable names as the backend
consumer in backend/src/services/kafka_consumer.py. KAFKA_TOPICS names the single
topic this producer publishes to (and the consumer reads from).
"""

from __future__ import annotations

import json
import math
import os
import threading
import uuid
from dataclasses import dataclass
from typing import Any


ALLOWED_STATUSES = {"AVAILABLE", "ON_TRIP", "ON_DELIVERY", "MAINTENANCE"}
ALLOWED_TRIP_STATUSES = {"ACTIVE", "COMPLETED"}


def _vehicle_ids_from_env() -> tuple[tuple[str, ...], str | None]:
    raw_ids = [item.strip() for item in os.getenv("SIMULATION_VEHICLE_IDS", "").split(",") if item.strip()]
    if len(raw_ids) != 5:
        return (), "SIMULATION_VEHICLE_IDS must contain exactly five registered vehicle UUIDs."

    normalized = []
    try:
        normalized = [str(uuid.UUID(item)) for item in raw_ids]
    except (ValueError, AttributeError):
        return (), "SIMULATION_VEHICLE_IDS must contain valid UUIDs."
    if len(set(normalized)) != 5:
        return (), "SIMULATION_VEHICLE_IDS must contain five unique UUIDs."
    return tuple(normalized), None


def _positive_float_from_env(name: str, default: float) -> tuple[float, str | None]:
    raw = os.getenv(name, str(default)).strip()
    try:
        value = float(raw)
    except ValueError:
        return default, f"{name} must be a positive number."
    if not math.isfinite(value) or value <= 0:
        return default, f"{name} must be a positive number."
    return value, None


@dataclass(frozen=True)
class SimulationSettings:
    vehicle_ids: tuple[str, ...]
    route_id: str
    speed_kph: float
    publish_interval_seconds: float
    topic: str
    bootstrap_servers: str
    kafka_config: dict[str, str | None]
    publish_error: str | None

    @classmethod
    def from_env(cls) -> "SimulationSettings":
        vehicle_ids, ids_error = _vehicle_ids_from_env()
        speed_kph, speed_error = _positive_float_from_env("SIMULATION_SPEED_KPH", 42.0)
        interval, interval_error = _positive_float_from_env("SIMULATION_TELEMETRY_INTERVAL_SECONDS", 1.0)
        bootstrap_servers = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "").strip()
        topics = tuple(name.strip() for name in os.getenv("KAFKA_TOPICS", "").split(",") if name.strip())
        topic = topics[0] if topics else ""
        route_id = os.getenv("SIMULATION_ROUTE_ID", "mumbai-thane").strip() or "mumbai-thane"

        username = os.getenv("KAFKA_SASL_USERNAME")
        password = os.getenv("KAFKA_SASL_PASSWORD")
        mechanism = os.getenv("KAFKA_SASL_MECHANISM")
        if mechanism:
            mechanism = mechanism.strip().upper()
        security_protocol = os.getenv("KAFKA_SECURITY_PROTOCOL")
        if security_protocol:
            security_protocol = security_protocol.strip().upper()
        ssl_ca_location = os.getenv("KAFKA_SSL_CA_LOCATION")
        errors = [error for error in (ids_error, speed_error, interval_error) if error]
        if not bootstrap_servers:
            errors.append("KAFKA_BOOTSTRAP_SERVERS is not configured.")
        if not topics:
            errors.append("KAFKA_TOPICS must name one topic for the simulation producer.")
        elif len(topics) > 1:
            errors.append("KAFKA_TOPICS must name exactly one topic for the simulation producer.")
        elif topic.startswith("^"):
            errors.append("KAFKA_TOPICS must be a literal topic name for the simulation producer.")
        if bool(username) != bool(password):
            errors.append("KAFKA_SASL_USERNAME and KAFKA_SASL_PASSWORD must be set together.")
        if username and not mechanism:
            errors.append("KAFKA_SASL_MECHANISM is required when SASL credentials are set.")

        kafka_config: dict[str, str | None] = {"bootstrap_servers": bootstrap_servers}
        if os.getenv("KAFKA_CLIENT_ID"):
            kafka_config["client_id"] = os.environ["KAFKA_CLIENT_ID"]
        if security_protocol or username:
            kafka_config["security_protocol"] = security_protocol or "SASL_SSL"
        if mechanism:
            kafka_config["sasl_mechanism"] = mechanism
        if username:
            kafka_config["sasl_plain_username"] = username
            kafka_config["sasl_plain_password"] = password or ""
        if ssl_ca_location:
            kafka_config["ssl_cafile"] = ssl_ca_location

        return cls(
            vehicle_ids=vehicle_ids,
            route_id=route_id,
            speed_kph=speed_kph,
            publish_interval_seconds=interval,
            topic=topic,
            bootstrap_servers=bootstrap_servers,
            kafka_config=kafka_config,
            publish_error=" ".join(errors) or None,
        )

    def public_dict(self) -> dict[str, Any]:
        return {
            "vehicle_ids": list(self.vehicle_ids),
            "route_id": self.route_id,
            "speed_kph": self.speed_kph,
            "publish_interval_seconds": self.publish_interval_seconds,
            "topic": self.topic,
            "publish_enabled": self.publish_error is None,
            "publish_message": self.publish_error,
        }


def validate_telemetry_event(payload: Any, settings: SimulationSettings) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ValueError("Each telemetry event must be a JSON object.")
    if type(payload.get("schema_version")) is not int or payload["schema_version"] != 1:
        raise ValueError("schema_version must be 1.")
    if payload.get("event_type") != "vehicle.telemetry":
        raise ValueError('event_type must be "vehicle.telemetry".')

    vehicle_id = payload.get("vehicle_id")
    if not isinstance(vehicle_id, str) or vehicle_id not in settings.vehicle_ids:
        raise ValueError("vehicle_id must be one of the five configured simulation vehicles.")

    location = payload.get("location")
    if not isinstance(location, dict):
        raise ValueError("location must contain numeric lat and lon fields.")
    lat, lon = location.get("lat"), location.get("lon")
    if isinstance(lat, bool) or not isinstance(lat, (int, float)) or not math.isfinite(lat) or not -90 <= lat <= 90:
        raise ValueError("location.lat must be a finite WGS84 latitude.")
    if isinstance(lon, bool) or not isinstance(lon, (int, float)) or not math.isfinite(lon) or not -180 <= lon <= 180:
        raise ValueError("location.lon must be a finite WGS84 longitude.")

    status = payload.get("status")
    if not isinstance(status, str) or status not in ALLOWED_STATUSES:
        raise ValueError("status must be AVAILABLE, ON_TRIP, ON_DELIVERY, or MAINTENANCE.")
    moving = payload.get("moving")
    if not isinstance(moving, bool):
        raise ValueError("moving must be a boolean.")
    speed = payload.get("speed_kph")
    if isinstance(speed, bool) or not isinstance(speed, (int, float)) or not math.isfinite(speed) or speed < 0:
        raise ValueError("speed_kph must be a finite non-negative number.")

    event = {
        "schema_version": 1,
        "event_type": "vehicle.telemetry",
        "vehicle_id": vehicle_id,
        "location": {"lat": float(lat), "lon": float(lon)},
        "status": status,
        "moving": moving,
        "speed_kph": float(speed),
    }
    energy = payload.get("energy_percentage")
    if energy is not None:
        if isinstance(energy, bool) or not isinstance(energy, (int, float)) or not math.isfinite(energy) or not 0 <= energy <= 100:
            raise ValueError("energy_percentage must be a finite number from 0 to 100.")
        event["energy_percentage"] = float(energy)

    for optional_string in ("driver_id", "trip_id"):
        value = payload.get(optional_string)
        if value is not None:
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{optional_string} must be a non-empty string when provided.")
            event[optional_string] = value

    trip_status = payload.get("trip_status")
    if trip_status is not None:
        if "trip_id" not in event or not isinstance(trip_status, str) or trip_status not in ALLOWED_TRIP_STATUSES:
            raise ValueError("trip_status requires trip_id and must be ACTIVE or COMPLETED.")
        event["trip_status"] = trip_status

    return event


class VehicleTelemetryProducer:
    """Keep one kafka-python producer and synchronously confirm each snapshot."""

    def __init__(self) -> None:
        self._producer = None
        self._client_config: dict[str, str | None] | None = None
        self._lock = threading.Lock()

    def publish_events(self, events: list[dict[str, Any]], settings: SimulationSettings) -> None:
        if settings.publish_error:
            raise RuntimeError(settings.publish_error)
        if not events:
            raise ValueError("At least one telemetry event is required.")

        with self._lock:
            if self._producer is None or self._client_config != settings.kafka_config:
                if self._producer is not None:
                    self._producer.close(timeout=5)
                try:
                    from kafka import KafkaProducer
                except ImportError as exc:
                    raise RuntimeError("Kafka support is unavailable; install kafka-python.") from exc
                self._producer = KafkaProducer(**settings.kafka_config)
                self._client_config = dict(settings.kafka_config)

            futures = [
                self._producer.send(
                    settings.topic,
                    key=event["vehicle_id"].encode("utf-8"),
                    value=json.dumps(event, separators=(",", ":"), allow_nan=False).encode("utf-8"),
                )
                for event in events
            ]
            self._producer.flush(timeout=10)
            delivery_errors = []
            for future in futures:
                try:
                    future.get(timeout=1)
                except Exception as error:
                    delivery_errors.append(error)
            if delivery_errors:
                raise RuntimeError(f"Kafka rejected telemetry: {delivery_errors[0]}")

    def close(self) -> None:
        with self._lock:
            if self._producer is not None:
                self._producer.close(timeout=5)
                self._producer = None
                self._client_config = None

