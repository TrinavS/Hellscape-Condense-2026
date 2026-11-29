from pathlib import Path
import sys

BUILD_DIR = Path(__file__).resolve().parents[1] / "core" / "build"
MAP_PATH = Path(__file__).resolve().parents[1] / "static" / "network" / "network.bin"
sys.path.insert(0, str(BUILD_DIR))

import routing_engine

engine = routing_engine.RoutingEngine()


loaded = engine.load_map(str(MAP_PATH))

if not loaded:
    raise RuntimeError("Failed to load map")

print("Nodes:", engine.node_count)
print("Arcs:", engine.arc_count)

result = engine.find_route(0, 100, "DISTANCE")

print("Route found:", result["found"])
print("Distance:", result["distance_km"], "km")
print("Travel time:", result["travel_time_minutes"], "minutes")
print("Path:", result["path"])
print("Coordinates:", result["coordinates"])
