from flask import Flask

# dev imports
from .src.routes.test import test_bp
from .src.routes.driver import driver_bp
from .src.routes.vehicle import vehicle_bp
from .src.routes.trips import trips_bp

app = Flask(__name__)

# blueprints
app.register_blueprint(test_bp) # /api/test
app.register_blueprint(driver_bp) # /api/driver
app.register_blueprint(vehicle_bp) # /api/vehicle
app.register_blueprint(trips_bp) # /api/trips

if __name__ == "__main__":
    app.run(port=6050, debug=True)

