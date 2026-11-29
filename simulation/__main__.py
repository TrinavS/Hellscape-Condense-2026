"""Wayfinder Network Lab — standalone simulation viewer.

Run from the repository root:

    python simulation/__main__.py

The page is served on http://127.0.0.1:6060 and reads the generated
artifacts from simulation/static/network/.
"""

import atexit

from dotenv import load_dotenv
from flask import Flask, render_template

load_dotenv()

from .services.routing_service import RoutingService
from .routes.routing import init_routing_routes
from .routes.telemetry import telemetry_bp, telemetry_producer

app = Flask(__name__)

routing_service = RoutingService()
app.register_blueprint(init_routing_routes(routing_service))
app.register_blueprint(telemetry_bp)
atexit.register(telemetry_producer.close)

@app.get("/")
def index():
    return render_template("index.html")


@app.get("/health")
def health():
    return {"ok": True, "service": "wayfinder-network-lab"}


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=6060, debug=True)
