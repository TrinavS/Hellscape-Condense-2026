
import sys
from pathlib import Path

# Project paths
BASE_DIR = Path(__file__).resolve().parents[1]
CORE_BUILD = BASE_DIR / "core" / "build"
MAP_FILE = BASE_DIR / "static" / "network" / "network.bin"

# Import compiled C++ module
if str(CORE_BUILD) not in sys.path:
    sys.path.insert(0, str(CORE_BUILD))

import routing_engine


class RoutingService:
    def __init__(self):
        self.engine = routing_engine.RoutingEngine()

        if not self.engine.load_map(str(MAP_FILE)):
            raise RuntimeError("Failed to load routing network")

        print("Routing service initialized")
        print(f"Nodes: {self.engine.node_count}")
        print(f"Arcs: {self.engine.arc_count}")

    def find_route(self, start: int, goal: int, mode: str = "DISTANCE"):
        if mode not in ("DISTANCE", "TIME"):
            raise ValueError("Mode must be DISTANCE or TIME")

        result = self.engine.find_route(start, goal, mode)

        if not result["found"]:
            return None

        return {
            "path": result["path"],
            "coordinates": result["coordinates"],
            "distance_km": result["distance_km"],
            "travel_time_minutes": result["travel_time_minutes"],
            "total_cost": result["total_cost"]
        }

    def get_network_info(self):
        return {
            "node_count": self.engine.node_count,
            "arc_count": self.engine.arc_count
        }
