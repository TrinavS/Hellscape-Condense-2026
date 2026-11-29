from flask import Flask

# dev imports
from .src.routes.test import test_bp
from .src.routes.driver import driver_bp
from .src.routes.vehicle import vehicle_bp
from .src.routes.trips import trips_bp
from .src.auth.auth import auth_bp
from .src.routes.dashboard import dashboard_bp
from .src.routes.costing import costing_bp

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

if __name__ == "__main__":
    app.run(port=6050, debug=True)

