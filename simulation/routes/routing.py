
import json
import math
import os
import threading
import time
from collections import OrderedDict
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import Blueprint, request, jsonify

routing_bp = Blueprint("routing", __name__, url_prefix="/api/routing")
OSRM_BASE_URL = os.environ.get(
    "WAYFINDER_OSRM_URL", "https://router.project-osrm.org"
).rstrip("/")
_live_route_cache = OrderedDict()
_live_route_lock = threading.Lock()
_last_live_route_request = 0.0


def init_routing_routes(routing_service):

    @routing_bp.route("/live-route", methods=["GET"])
    def live_route():
        values = [
            request.args.get("start_lat", type=float),
            request.args.get("start_lng", type=float),
            request.args.get("end_lat", type=float),
            request.args.get("end_lng", type=float),
        ]
        if any(value is None or not math.isfinite(value) for value in values):
            return jsonify({"error": "Four finite start/end coordinates are required"}), 400

        start_lat, start_lng, end_lat, end_lng = values
        if not (-85.0511 <= start_lat <= 85.0511 and -85.0511 <= end_lat <= 85.0511):
            return jsonify({"error": "Latitude is outside the supported map range"}), 400
        if not (-180 <= start_lng <= 180 and -180 <= end_lng <= 180):
            return jsonify({"error": "Longitude must be between -180 and 180"}), 400

        key = tuple(round(value, 5) for value in values)
        global _last_live_route_request
        with _live_route_lock:
            cached = _live_route_cache.get(key)
            if cached is not None:
                _live_route_cache.move_to_end(key)
                return jsonify(cached), 200

            delay = 1.05 - (time.monotonic() - _last_live_route_request)
            if delay > 0:
                time.sleep(delay)

            coordinates = f"{start_lng},{start_lat};{end_lng},{end_lat}"
            query = urlencode({"overview": "full", "geometries": "geojson", "steps": "false"})
            url = f"{OSRM_BASE_URL}/route/v1/driving/{coordinates}?{query}"
            outbound = Request(
                url,
                headers={"User-Agent": "Wayfinder-Network-Lab/1.0 (local fleet simulation)"},
            )
            try:
                with urlopen(outbound, timeout=20) as response:
                    payload = json.loads(response.read().decode("utf-8"))
            except (URLError, TimeoutError, json.JSONDecodeError) as error:
                _last_live_route_request = time.monotonic()
                return jsonify({"error": f"Live routing service is unavailable: {error}"}), 502
            _last_live_route_request = time.monotonic()

            if payload.get("code") != "Ok" or not payload.get("routes"):
                return jsonify({"error": payload.get("message", "No road route found for this trip")}), 502

            route = payload["routes"][0]
            result = {
                "source": "OpenStreetMap / OSRM",
                "distance_m": route["distance"],
                "duration_s": route["duration"],
                "coordinates": route["geometry"]["coordinates"],
            }
            _live_route_cache[key] = result
            if len(_live_route_cache) > 64:
                _live_route_cache.popitem(last=False)
            return jsonify(result), 200

    @routing_bp.route("/route", methods=["POST"])
    def calculate_route():
        data = request.get_json(silent=True)

        if not data:
            return jsonify({"error": "JSON body required"}), 400

        start = data.get("start")
        goal = data.get("goal")
        mode = data.get("mode", "DISTANCE").upper()

        if start is None or goal is None:
            return jsonify({"error": "Start and goal are required"}), 400

        if not isinstance(start, int) or isinstance(start, bool):
            return jsonify({"error": "Start must be a node ID"}), 400

        if not isinstance(goal, int) or isinstance(goal, bool):
            return jsonify({"error": "Goal must be a node ID"}), 400

        if mode not in ("DISTANCE", "TIME"):
            return jsonify({"error": "Invalid routing mode"}), 400

        try:
            result = routing_service.find_route(start, goal, mode)

            if result is None:
                return jsonify({
                    "found": False,
                    "message": "No route found"
                }), 404

            return jsonify({
                "found": True,
                "route": result
            }), 200

        except ValueError as e:
            return jsonify({"error": str(e)}), 400

        except Exception as e:
            return jsonify({"error": "Routing failed"}), 500

    @routing_bp.route("/network", methods=["GET"])
    def network_info():
        return jsonify(routing_service.get_network_info()), 200

    return routing_bp
