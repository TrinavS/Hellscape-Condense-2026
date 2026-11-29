"""Standalone, topic-agnostic Kafka consumer for the backend.

Install the optional client with ``python -m pip install -r backend/requirements-kafka.txt``.
Run from the repository root with ``python -m backend.src.services.kafka_consumer``.

Configuration is supplied through environment variables:
  KAFKA_BOOTSTRAP_SERVERS  required, comma-separated broker addresses
  KAFKA_GROUP_ID           consumer group (default: wayfinder-backend)
  KAFKA_TOPICS             required, comma-separated names/patterns; no topic is hardcoded
  KAFKA_AUTO_OFFSET_RESET  earliest or latest (default: earliest)
  KAFKA_MESSAGE_HANDLER   optional ``package.module:function`` for raw record processing

Topic entries beginning with ``^`` are regular-expression subscriptions supported by
the Confluent Python client. Without a custom handler, records are consumed as opaque
bytes and only metadata is logged. The consumer commits each offset synchronously only
after its handler returns successfully.
"""

from __future__ import annotations

import importlib
import logging
import os
import signal
import threading
from dataclasses import dataclass
from typing import Callable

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
    group_id: str
    topics: tuple[str, ...]
    offset_reset: str
    client_id: str | None = None
    security_protocol: str | None = None
    sasl_mechanism: str | None = None
    sasl_username: str | None = None
    sasl_password: str | None = None
    ssl_ca_location: str | None = None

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

        offset_reset = os.getenv("KAFKA_AUTO_OFFSET_RESET", "earliest").strip().lower()
        if offset_reset not in {"earliest", "latest", "error"}:
            raise ValueError("KAFKA_AUTO_OFFSET_RESET must be earliest, latest, or error")

        username = os.getenv("KAFKA_SASL_USERNAME")
        password = os.getenv("KAFKA_SASL_PASSWORD")
        if bool(username) != bool(password):
            raise ValueError("KAFKA_SASL_USERNAME and KAFKA_SASL_PASSWORD must be set together")
        mechanism = os.getenv("KAFKA_SASL_MECHANISM")
        security_protocol = os.getenv("KAFKA_SECURITY_PROTOCOL")
        if username and not mechanism:
            raise ValueError("KAFKA_SASL_MECHANISM is required when SASL credentials are set")

        return cls(
            bootstrap_servers=bootstrap_servers,
            group_id=os.getenv("KAFKA_GROUP_ID", "wayfinder-backend").strip(),
            topics=topics,
            offset_reset=offset_reset,
            client_id=os.getenv("KAFKA_CLIENT_ID"),
            security_protocol=security_protocol or ("SASL_SSL" if username else None),
            sasl_mechanism=mechanism,
            sasl_username=username,
            sasl_password=password,
            ssl_ca_location=os.getenv("KAFKA_SSL_CA_LOCATION"),
        )

    def client_config(self) -> dict[str, str | bool]:
        config: dict[str, str | bool] = {
            "bootstrap.servers": self.bootstrap_servers,
            "group.id": self.group_id,
            "auto.offset.reset": self.offset_reset,
            "enable.auto.commit": False,
            "enable.auto.offset.store": False,
        }
        if self.client_id:
            config["client.id"] = self.client_id
        if self.security_protocol:
            config["security.protocol"] = self.security_protocol
        if self.sasl_mechanism:
            config["sasl.mechanism"] = self.sasl_mechanism
        if self.sasl_username:
            config["sasl.username"] = self.sasl_username
            config["sasl.password"] = self.sasl_password or ""
        if self.ssl_ca_location:
            config["ssl.ca.location"] = self.ssl_ca_location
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


def _load_handler(spec: str | None) -> MessageHandler:
    if not spec:
        return _metadata_handler
    module_name, separator, function_name = spec.partition(":")
    if not separator or not module_name or not function_name:
        raise ValueError("KAFKA_MESSAGE_HANDLER must be formatted as package.module:function")
    handler = getattr(importlib.import_module(module_name), function_name)
    if not callable(handler):
        raise ValueError(f"Configured Kafka handler is not callable: {spec}")
    return handler


def _to_record(message) -> KafkaRecord:
    timestamp_type, timestamp = message.timestamp()
    del timestamp_type
    return KafkaRecord(
        topic=message.topic(),
        partition=message.partition(),
        offset=message.offset(),
        key=message.key(),
        value=message.value(),
        timestamp=timestamp if timestamp >= 0 else None,
        headers=message.headers(),
    )


def run_consumer(settings: ConsumerSettings, handler: MessageHandler) -> None:
    """Consume records until shutdown; handler failures leave the record uncommitted."""
    try:
        from confluent_kafka import Consumer, KafkaError, KafkaException
    except ImportError as exc:
        raise RuntimeError(
            "Kafka support is optional; install backend/requirements-kafka.txt first"
        ) from exc

    consumer = Consumer(settings.client_config())
    try:
        consumer.subscribe(list(settings.topics))
        log.info("Kafka consumer subscribed to %s", ", ".join(settings.topics))
        while not _stop.is_set():
            message = consumer.poll(1.0)
            if message is None:
                continue
            if message.error() is not None:
                if message.error().code() == KafkaError._PARTITION_EOF:
                    continue
                raise KafkaException(message.error())

            handler(_to_record(message))
            committed = consumer.commit(message=message, asynchronous=False)
            commit_errors = [partition.error for partition in committed or [] if partition.error]
            if commit_errors:
                raise RuntimeError(f"Kafka offset commit failed: {commit_errors}")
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
