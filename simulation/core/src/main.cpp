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
    std::cout << "Path: ";

    for (uint32_t node : result.path) {
        std::cout << node << " ";
    }

    std::cout << "\nTotal cost: " << result.total_cost;

    if (mode == algorithms::CostMode::DISTANCE) {
        std::cout << " metres\n";
    } else {
        std::cout << " deciseconds\n";
        std::cout << "Travel time: "
                  << result.total_cost / 10.0 << " seconds\n";
    }

    return 0;
}
