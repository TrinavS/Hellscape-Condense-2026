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
import os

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


if (
    __name__ == "__main__"
    and os.environ.get("WERKZEUG_RUN_MAIN") == "true"
    and os.getenv("KAFKA_BOOTSTRAP_SERVERS")
    and os.getenv("KAFKA_TOPICS")
):
    import atexit
    import threading

    from .src.services.kafka_consumer import ConsumerSettings, _load_handler, _stop, run_consumer

    def _start_backend_kafka_consumer():
        try:
            settings = ConsumerSettings.from_env()
            handler = _load_handler(os.getenv("KAFKA_MESSAGE_HANDLER"))
            run_consumer(settings, handler)
        except Exception:
            app.logger.exception("Kafka consumer stopped unexpectedly")

    _kafka_consumer_thread = threading.Thread(
        target=_start_backend_kafka_consumer,
        name="backend-kafka-consumer",
        daemon=True,
    )
    _kafka_consumer_thread.start()

    def _stop_backend_kafka_consumer():
        _stop.set()
        _kafka_consumer_thread.join(timeout=5)

    atexit.register(_stop_backend_kafka_consumer)

if __name__ == "__main__":
    app.run(port=8020, debug=True)

