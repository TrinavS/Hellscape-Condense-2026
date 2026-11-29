
#pragma once

#include <cstdint>
#include <vector>
#include "../graph/Graph.hpp"

namespace algorithms {

enum class CostMode {
    DISTANCE,
    TRAVEL_TIME
};

struct RouteResult {
    std::vector<uint32_t> path;
    uint64_t total_cost = 0;

    bool found() const {
        return !path.empty();
    }
};

class AStar {
public:
    RouteResult findPath(
        const graph::Graph& graph,
        uint32_t start,
        uint32_t goal,
        CostMode mode
    ) const;
};

}
