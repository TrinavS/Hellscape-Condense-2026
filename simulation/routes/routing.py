
from flask import Blueprint, request, jsonify

routing_bp = Blueprint("routing", __name__, url_prefix="/api/routing")


def init_routing_routes(routing_service):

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
