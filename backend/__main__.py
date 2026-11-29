from flask import Flask

# dev imports
from .src.routes.test import test_bp
from .src.routes.driver import driver_bp
from .src.routes.vehicle import vehicle_bp
from .src.routes.trips import trips_bp
from .src.auth.auth import auth_bp
from .src.routes.dashboard import dashboard_bp
from .src.routes.costing import costing_bp
from .src.routes.maintainance import maintenance_bp
from .src.routes.fatigue import fatigue_bp

from datetime import timedelta
import atexit
import os
import threading
import time

from flask_jwt_extended import JWTManager


app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = os.environ["JWT_SECRET_KEY"]
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(hours=1)
jwt = JWTManager(app)

# blueprints
app.register_blueprint(test_bp) # /api/test
app.register_blueprint(driver_bp) # /api/driver
app.register_blueprint(vehicle_bp) # /api/vehicle
app.register_blueprint(trips_bp) # /api/trip
app.register_blueprint(auth_bp) # /api/auth
app.register_blueprint(dashboard_bp) # /api/dashboard
app.register_blueprint(costing_bp) # /api/costing
app.register_blueprint(maintenance_bp) # /api/maintainance
app.register_blueprint(fatigue_bp) # /api/fatigue


_kafka_thread: threading.Thread | None = None
_kafka_lock = threading.Lock()


def _env_flag(name: str, default: str) -> bool:
    return os.getenv(name, default).strip().lower() in {"1", "true", "yes", "on"}


def _start_kafka_consumer() -> None:
    """Start exactly one consumer thread in whichever process imports this app."""
    global _kafka_thread
    if not _env_flag("KAFKA_CONSUMER_ENABLED", "1"):
        return
    if not os.getenv("KAFKA_BOOTSTRAP_SERVERS") or not os.getenv("KAFKA_TOPICS"):
        return

    with _kafka_lock:
        if _kafka_thread is not None and _kafka_thread.is_alive():
            return
        from .src.services.kafka_consumer import ConsumerSettings, _load_handler, _stop, run_consumer

        def consume() -> None:
            try:
                settings = ConsumerSettings.from_env()
                handler = _load_handler(os.getenv("KAFKA_MESSAGE_HANDLER"))
                run_consumer(settings, handler)
            except Exception:
                app.logger.exception("Kafka consumer stopped unexpectedly")

        _kafka_thread = threading.Thread(
            target=consume,
            name="backend-kafka-consumer",
            daemon=True,
        )
        _kafka_thread.start()


def _stop_kafka_consumer() -> None:
    from .src.services.kafka_consumer import _stop

    _stop.set()
    if _kafka_thread is not None and _kafka_thread.is_alive():
        _kafka_thread.join(timeout=5)


def _log_memory_usage() -> None:
    """Report container RSS when MEMORY_LOG_INTERVAL_SECONDS is configured."""
    try:
        with open("/proc/self/status", encoding="utf-8") as status:
            for line in status:
                if line.startswith("VmRSS:"):
                    app.logger.info("process RSS: %s kB", line.split()[1])
                    return
    except OSError:
        pass


def _start_memory_logger() -> None:
    raw_interval = os.getenv("MEMORY_LOG_INTERVAL_SECONDS", "").strip()
    if not raw_interval:
        return
    try:
        interval = float(raw_interval)
    except ValueError:
        return
    if interval <= 0:
        return

    def report() -> None:
        while True:
            _log_memory_usage()
            time.sleep(interval)

    threading.Thread(target=report, name="memory-logger", daemon=True).start()


_start_kafka_consumer()
_start_memory_logger()
atexit.register(_stop_kafka_consumer)


if __name__ == "__main__":
    app.run(port=int(os.getenv("PORT", "8020")))
