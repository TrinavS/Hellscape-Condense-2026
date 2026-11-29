#include "graph/Graph.hpp"
#include "algorithm/Astar.hpp"

#include <iostream>
#include <cstdlib>

int main(int argc, char* argv[]) {
    if (argc < 4) {
        std::cout << "Usage: ./routing_test <map.bin> <start> <goal> [DISTANCE|TIME]\n";
        return 1;
    }

    graph::Graph roadGraph;

    if (!roadGraph.load(argv[1])) {
        std::cerr << "Failed to load graph\n";
        return 1;
    }

    uint32_t start = std::stoul(argv[2]);
    uint32_t goal = std::stoul(argv[3]);

    algorithms::CostMode mode = algorithms::CostMode::DISTANCE;

    if (argc >= 5 && std::string(argv[4]) == "TIME") {
        mode = algorithms::CostMode::TRAVEL_TIME;
    }

    algorithms::AStar astar;

    auto result = astar.findPath(roadGraph, start, goal, mode);

    if (!result.found()) {
        std::cout << "No route found\n";
        return 0;
    }

    std::cout << "\nRoute found!\n";

    std::cout << "Nodes: " << result.path.size() << '\n';

    std::cout << "Distance: "
            << result.total_distance_m / 1000.0
            << " km\n";

    std::cout << "Travel time: "
            << result.total_time_ds / 600.0
            << " minutes\n";

    std::cout << "Optimized cost: "
            << result.total_cost << '\n';

    std::cout << "\nCoordinates:\n";

    for (const auto& [lat, lng] : result.coordinates) {
        std::cout << lat << ", " << lng << '\n';
    }
    return 0;
}
