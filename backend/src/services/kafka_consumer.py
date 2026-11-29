"""Standalone, topic-agnostic Kafka consumer for the backend.

Install the client with ``python -m pip install kafka-python``.
Run from the repository root with ``python -m backend.src.services.kafka_consumer``.

Configuration is supplied through environment variables:
  KAFKA_BOOTSTRAP_SERVERS  required, comma-separated broker addresses
  KAFKA_TOPICS             required, comma-separated names/patterns; no topic is hardcoded
  KAFKA_AUTO_OFFSET_RESET  earliest or latest (default: latest)
  KAFKA_API_VERSION        optional dotted broker version (default: 0.10.2)
  KAFKA_MESSAGE_HANDLER   optional ``package.module:function`` for raw record processing

This consumer deliberately does not join a consumer group: it assigns itself every
partition of the configured topics, so no group.id or group ACL is required. Offsets
are not committed, which means each start reads from the configured reset position
(latest by default) and every running instance reads all partitions. Topic entries
beginning with ``^`` are treated as regular expressions over the broker's topic list.
Without a custom handler, records are consumed as opaque bytes and only metadata is
logged.
"""

from __future__ import annotations

import importlib
import logging
import os
import re
import signal
import threading
from dataclasses import dataclass
from typing import Any, Callable

log = logging.getLogger("backend.kafka_consumer")
_stop = threading.Event()


@dataclass(frozen=True)
class KafkaRecord:
    """A consumed Kafka record, preserving key/value bytes without a schema assumption."""

    topic: str
    partition: int
    offset: int
    key: bytes | None
    value: bytes | None
    timestamp: int | None
    headers: list[tuple[str, bytes | None]] | None


MessageHandler = Callable[[KafkaRecord], None]


@dataclass(frozen=True)
class ConsumerSettings:
    bootstrap_servers: str
    topics: tuple[str, ...]
    offset_reset: str
    client_id: str | None = None
    security_protocol: str | None = None
    sasl_mechanism: str | None = None
    sasl_username: str | None = None
    sasl_password: str | None = None
    ssl_ca_location: str | None = None
    api_version: tuple[int, int, int] = (0, 10, 2)

    @classmethod
    def from_env(cls) -> "ConsumerSettings":
        bootstrap_servers = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "").strip()
        if not bootstrap_servers:
            raise ValueError("KAFKA_BOOTSTRAP_SERVERS must be configured")

        topics = tuple(
            topic.strip()
            for topic in os.getenv("KAFKA_TOPICS", "").split(",")
            if topic.strip()
        )
        if not topics:
            raise ValueError("KAFKA_TOPICS must list one or more topics or patterns")

        offset_reset = os.getenv("KAFKA_AUTO_OFFSET_RESET", "latest").strip().lower()
        if offset_reset not in {"earliest", "latest"}:
            raise ValueError("KAFKA_AUTO_OFFSET_RESET must be earliest or latest")

        raw_api_version = os.getenv("KAFKA_API_VERSION", "").strip()
        if raw_api_version:
            try:
                parts = tuple(int(part) for part in raw_api_version.split("."))
            except ValueError as exc:
                raise ValueError("KAFKA_API_VERSION must be a dotted version such as 2.1.0") from exc
            if len(parts) != 3:
                raise ValueError("KAFKA_API_VERSION must be a dotted version such as 2.1.0")
            api_version = (parts[0], parts[1], parts[2])
        else:
            api_version = (0, 10, 2)

        username = os.getenv("KAFKA_SASL_USERNAME")
        password = os.getenv("KAFKA_SASL_PASSWORD")
        if bool(username) != bool(password):
            raise ValueError("KAFKA_SASL_USERNAME and KAFKA_SASL_PASSWORD must be set together")
        mechanism = os.getenv("KAFKA_SASL_MECHANISM")
        if mechanism:
            mechanism = mechanism.strip().upper()
        security_protocol = os.getenv("KAFKA_SECURITY_PROTOCOL")
        if security_protocol:
            security_protocol = security_protocol.strip().upper()
        if username and not mechanism:
            raise ValueError("KAFKA_SASL_MECHANISM is required when SASL credentials are set")

        return cls(
            bootstrap_servers=bootstrap_servers,
            topics=topics,
            offset_reset=offset_reset,
            client_id=os.getenv("KAFKA_CLIENT_ID"),
            security_protocol=security_protocol or ("SASL_SSL" if username else None),
            sasl_mechanism=mechanism,
            sasl_username=username,
            sasl_password=password,
            ssl_ca_location=os.getenv("KAFKA_SSL_CA_LOCATION"),
            api_version=api_version,
        )

    def client_config(self) -> dict[str, Any]:
        # group_id=None disables group coordination entirely: no coordinator lookup,
        # no group ACL requirement, and no committed offsets. Fetch sizes are kept
        # small so a large backlog cannot be buffered into memory in one shot.
        config: dict[str, Any] = {
            "bootstrap_servers": self.bootstrap_servers,
            "group_id": None,
            "auto_offset_reset": self.offset_reset,
            "enable_auto_commit": False,
            "api_version": self.api_version,
            "fetch_min_bytes": 1,
            "fetch_max_bytes": 4 * 1024 * 1024,
            "max_partition_fetch_bytes": 512 * 1024,
            "fetch_max_wait_ms": 500,
        }
        if self.client_id:
            config["client_id"] = self.client_id
        if self.security_protocol:
            config["security_protocol"] = self.security_protocol
        if self.sasl_mechanism:
            config["sasl_mechanism"] = self.sasl_mechanism
        if self.sasl_username:
            config["sasl_plain_username"] = self.sasl_username
            config["sasl_plain_password"] = self.sasl_password or ""
        if self.ssl_ca_location:
            config["ssl_cafile"] = self.ssl_ca_location
        return config


def _metadata_handler(record: KafkaRecord) -> None:
    """Schema-neutral default handler; replace via KAFKA_MESSAGE_HANDLER to persist data."""
    log.info(
        "consumed Kafka record topic=%s partition=%d offset=%d key_bytes=%s value_bytes=%s",
        record.topic,
        record.partition,
        record.offset,
        len(record.key) if record.key is not None else None,
        len(record.value) if record.value is not None else None,
    )


def handle_vehicle_telemetry(record: KafkaRecord) -> None:
    """Consume v1 simulation GPS/status events and synchronize Mongo fleet state.

    Expected JSON: {"schema_version":1,"event_type":"vehicle.telemetry",
    "vehicle_id":"<UUID>","location":{"lat":12.97,"lon":77.59},
    "status":"AVAILABLE|ON_TRIP|ON_DELIVERY|MAINTENANCE", "moving":true,
    "speed_kph":32.5,"driver_id":"...","energy_percentage":82.0}
    """
    import json
    import math
    from ..models.vehicle import Vehicle
    from ..models.vehicle_telemetry import VehicleTelemetry
    from ..models.dispatch_request import DispatchRequest

    if record.value is None:
        raise ValueError("telemetry record has no value")
    try:
        payload = json.loads(record.value.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        _metadata_handler(record)
        return
    if not isinstance(payload, dict):
        _metadata_handler(record)
        return
    if payload.get("event_type") == "dispatch.request":
        from .fleet_engine_service import parse_requests
        from .dispatch_service import enqueue_dispatch
        from .ors_service import geocode_place
        request_payload = dict(payload.get("request", payload))
        place_labels = {}
        for field in ("pickup", "drop"):
            point = request_payload.get(field)
            place = point if isinstance(point, str) else (point.get("place") or point.get("name") or point.get("address") if isinstance(point, dict) else None)
            if place:
                resolved = geocode_place(place)
                request_payload[field] = {"lat": resolved["lat"], "lon": resolved["lon"]}
                place_labels[f"{resolved['lat']:.6f},{resolved['lon']:.6f}"] = resolved["label"]
        parsed = parse_requests({"requests": [request_payload]})
        item = parsed[0]
        existing = DispatchRequest.objects(request_id=item.request_id).first()
        if existing:
            log.info("ignoring duplicate dispatch request_id=%s", item.request_id)
            return
        DispatchRequest(
            request_id=item.request_id, weight=item.weight,
            pickup_lat=item.pickup_lat, pickup_lon=item.pickup_lon,
            drop_lat=item.drop_lat, drop_lon=item.drop_lon, priority=item.priority,
            pickup_label=place_labels.get(f"{item.pickup_lat:.6f},{item.pickup_lon:.6f}"),
            drop_label=place_labels.get(f"{item.drop_lat:.6f},{item.drop_lon:.6f}"),
        ).save()
        enqueue_dispatch()
        log.info("accepted dispatch request_id=%s from Kafka", item.request_id)
        return
    if payload.get("event_type") != "vehicle.telemetry":
        _metadata_handler(record)
        return
    if type(payload.get("schema_version")) is not int or payload["schema_version"] != 1:
        raise ValueError("vehicle.telemetry schema_version must be 1")
    vehicle_id = str(payload.get("vehicle_id") or "")
    vehicle = Vehicle.objects(vehicle_id=vehicle_id).first()
    if vehicle is None:
        log.warning("ignoring telemetry for unknown vehicle_id=%s", vehicle_id)
        return
    location = payload.get("location")
    if not isinstance(location, dict):
        raise ValueError("location must contain lat and lon")
    lat, lon = location.get("lat"), location.get("lon")
    if isinstance(lat, bool) or isinstance(lon, bool):
        raise ValueError("latitude and longitude must be numeric")
    lat, lon = float(lat), float(lon)
    if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("latitude/longitude are outside WGS84 bounds")
    status = str(payload.get("status") or "").upper()
    if status not in {"AVAILABLE", "ON_TRIP", "ON_DELIVERY", "MAINTENANCE"}:
        raise ValueError("status must be AVAILABLE, ON_TRIP, ON_DELIVERY, or MAINTENANCE")
    if "moving" not in payload or not isinstance(payload["moving"], bool):
        raise ValueError("moving must be a boolean")
    speed = payload.get("speed_kph")
    if speed is None or (
        isinstance(speed, bool)
        or not isinstance(speed, (int, float))
        or not math.isfinite(speed)
        or speed < 0
    ):
        raise ValueError("speed_kph must be a finite non-negative number")
    energy = payload.get("energy_percentage")
    if energy is not None and (
        isinstance(energy, bool)
        or not isinstance(energy, (int, float))
        or not math.isfinite(energy)
        or not 0 <= energy <= 100
    ):
        raise ValueError("energy_percentage must be a finite number from 0 to 100")
    vehicle.location = [lon, lat]
    if status:
        vehicle.status = status
    elif payload.get("moving") is True:
        vehicle.status = "ON_DELIVERY"
    vehicle.save()

    telemetry = VehicleTelemetry.objects(vehicle_id=vehicle_id).first() or VehicleTelemetry(vehicle_id=vehicle_id)
    telemetry.latitude, telemetry.longitude = lat, lon
    telemetry.driver_id = str(payload.get("driver_id") or telemetry.driver_id or "") or None
    telemetry.speed_kph = float(speed) if speed is not None else telemetry.speed_kph
    telemetry.moving = payload["moving"] if "moving" in payload else telemetry.moving
    telemetry.vehicle_status = status or vehicle.status
    telemetry.energy_percentage = float(energy) if energy is not None else telemetry.energy_percentage
    telemetry.save()
    trip_status = str(payload.get("trip_status") or "").upper()
    if payload.get("trip_id") and trip_status in {"ACTIVE", "COMPLETED"}:
        from ..models.trip import Trip
        trip = Trip.objects(trip_id=payload["trip_id"], vehicle_id=vehicle_id).first()
        if trip:
            if trip_status == "ACTIVE" and trip.status == "DRAFT":
                trip.start()
            elif trip_status == "COMPLETED" and trip.status == "ONGOING":
                trip.complete()
    if telemetry.driver_id:
        from .fatigue_service import FatigueStateError, start_driving, stop_driving
        try:
            if telemetry.moving:
                start_driving(telemetry.driver_id)
            else:
                stop_driving(telemetry.driver_id)
        except FatigueStateError:
            log.warning("ignoring fatigue update for invalid driver_id=%s", telemetry.driver_id)
    if vehicle.status == "AVAILABLE":
        from .dispatch_service import enqueue_dispatch
        enqueue_dispatch()
    log.info("updated telemetry vehicle_id=%s status=%s moving=%s", vehicle_id, vehicle.status, telemetry.moving)


def _load_handler(spec: str | None) -> MessageHandler:
    if not spec:
        return handle_vehicle_telemetry
    module_name, separator, function_name = spec.partition(":")
    if not separator or not module_name or not function_name:
        raise ValueError("KAFKA_MESSAGE_HANDLER must be formatted as package.module:function")
    handler = getattr(importlib.import_module(module_name), function_name)
    if not callable(handler):
        raise ValueError(f"Configured Kafka handler is not callable: {spec}")
    return handler


def _to_record(message) -> KafkaRecord:
    """Adapt a kafka-python ConsumerRecord to the schema-neutral KafkaRecord."""
    timestamp = message.timestamp
    return KafkaRecord(
        topic=message.topic,
        partition=message.partition,
        offset=message.offset,
        key=message.key,
        value=message.value,
        timestamp=timestamp if timestamp is not None and timestamp >= 0 else None,
        headers=message.headers,
    )


def _partitions_for_topics(consumer, topics: tuple[str, ...]) -> list:
    """Resolve literal topics and ``^`` regex patterns to every known partition."""
    from kafka import TopicPartition

    partitions: set = set()
    all_topics = None
    for entry in topics:
        if entry.startswith("^"):
            if all_topics is None:
                all_topics = consumer.topics()
            pattern = re.compile(entry)
            names = sorted(name for name in all_topics if pattern.fullmatch(name))
            if not names:
                log.warning("Kafka topic pattern %s matched no topics", entry)
        else:
            names = [entry]
        for name in names:
            partition_ids = consumer.partitions_for_topic(name) or set()
            if not partition_ids:
                log.warning("Kafka topic %s has no partitions", name)
                continue
            for partition in sorted(partition_ids):
                partitions.add(TopicPartition(name, partition))
    if not partitions:
        raise RuntimeError(f"No Kafka partitions found for configured topics: {', '.join(topics)}")
    return sorted(partitions)


def run_consumer(settings: ConsumerSettings, handler: MessageHandler) -> None:
    """Consume every partition until shutdown; no group is joined and offsets are not committed."""
    try:
        from kafka import KafkaConsumer
    except ImportError as exc:
        raise RuntimeError("Kafka support is optional; install kafka-python first") from exc

    consumer = KafkaConsumer(**settings.client_config())
    try:
        partitions = _partitions_for_topics(consumer, settings.topics)
        consumer.assign(partitions)
        if settings.offset_reset == "earliest":
            consumer.seek_to_beginning(*partitions)
        else:
            consumer.seek_to_end(*partitions)
        log.info(
            "Kafka consumer assigned %d partition(s) for %s without a group; offsets are not committed",
            len(partitions),
            ", ".join(settings.topics),
        )
        while not _stop.is_set():
            for records in consumer.poll(timeout_ms=1000, max_records=100).values():
                for message in records:
                    handler(_to_record(message))
    finally:
        consumer.close()


def main() -> int:
    logging.basicConfig(
        level=os.getenv("LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    try:
        settings = ConsumerSettings.from_env()
        handler = _load_handler(os.getenv("KAFKA_MESSAGE_HANDLER"))
    except (ImportError, ValueError) as exc:
        log.error("Kafka consumer configuration error: %s", exc)
        return 2

    def request_shutdown(signum, _frame) -> None:
        log.info("received signal %s; stopping Kafka consumer", signum)
        _stop.set()

    signal.signal(signal.SIGINT, request_shutdown)
    signal.signal(signal.SIGTERM, request_shutdown)
    run_consumer(settings, handler)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
