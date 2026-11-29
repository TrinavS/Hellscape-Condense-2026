#include "Astar.hpp"

#include <queue>
#include <vector>
#include <cmath>
#include <limits>
#include <functional>
#include <algorithm>
#include <iostream>

namespace algorithms {

namespace {

constexpr double EARTH_RADIUS = 6371000.0;
constexpr uint32_t INVALID_NODE = std::numeric_limits<uint32_t>::max();

double toRadians(double degrees) {
    return degrees * M_PI / 180.0;
}

double haversine(const models::Node& a, const models::Node& b) {
    double lat1 = toRadians(a.lat);
    double lat2 = toRadians(b.lat);

    double dLat = lat2 - lat1;
    double dLng = toRadians(b.lng - a.lng);

    double value =
        std::sin(dLat / 2) * std::sin(dLat / 2) +
        std::cos(lat1) * std::cos(lat2) *
        std::sin(dLng / 2) * std::sin(dLng / 2);

    return EARTH_RADIUS * 2.0 *
           std::asin(std::sqrt(std::clamp(value, 0.0, 1.0)));
}

}

RouteResult AStar::findPath(
    const graph::Graph& graph,
    uint32_t start,
    uint32_t goal,
    CostMode mode
) const {

    RouteResult result;

    const auto* startNode = graph.getNode(start);
    const auto* goalNode = graph.getNode(goal);

    if (!startNode || !goalNode) {
        return result;
    }

    const uint32_t count = static_cast<uint32_t>(graph.nodeCount());
    const uint64_t INF = std::numeric_limits<uint64_t>::max();

    // Maximum effective speed in metres per decisecond.
    double maxRate = 0.0;
    bool unsafeHeuristic = false;

    if (mode == CostMode::TRAVEL_TIME) {
        for (uint32_t i = 0; i < count; ++i) {
            for (const auto& arc : graph.getOutgoingArcs(i)) {
                if (arc.travel_time_ds == 0 && arc.distance_m > 0) {
                    unsafeHeuristic = true;
                    break;
                }

                if (arc.travel_time_ds > 0) {
                    double rate = static_cast<double>(arc.distance_m) /
                                  arc.travel_time_ds;
                    maxRate = std::max(maxRate, rate);
                }
            }

            if (unsafeHeuristic) break;
        }
    }

    auto heuristic = [&](uint32_t nodeId) -> uint64_t {
        if (mode == CostMode::TRAVEL_TIME &&
            (unsafeHeuristic || maxRate <= 0.0)) {
            return 0;
        }

        const auto* node = graph.getNode(nodeId);
        if (!node) return 0;

        double distance = haversine(*node, *goalNode);

        if (mode == CostMode::DISTANCE) {
            return static_cast<uint64_t>(distance);
        }

        return static_cast<uint64_t>(distance / maxRate);
    };

    std::vector<uint64_t> gScore(count, INF);
    std::vector<uint32_t> parent(count, INVALID_NODE);

    using QueueItem = std::pair<uint64_t, uint32_t>;

    std::priority_queue<
        QueueItem,
        std::vector<QueueItem>,
        std::greater<QueueItem>
    > openSet;

    gScore[start] = 0;
    openSet.push({heuristic(start), start});

    while (!openSet.empty()) {
        auto [fScore, current] = openSet.top();
        openSet.pop();


        if (current == goal) {
            result.total_cost = gScore[goal];

            uint32_t node = goal;

            while (node != INVALID_NODE) {
                result.path.push_back(node);

                if (node == start) break;

                node = parent[node];
            }

            std::reverse(result.path.begin(), result.path.end());

            if (result.path.empty() || result.path.front() != start) {
                return {};
            }

            // Collect coordinates
            for (uint32_t nodeId : result.path) {
                const auto* node = graph.getNode(nodeId);

                result.coordinates.push_back({
                    node->lat,
                    node->lng
                });
            }

            // Calculate distance and travel time
            for (size_t i = 0; i + 1 < result.path.size(); ++i) {
                uint32_t from = result.path[i];
                uint32_t to = result.path[i + 1];

                bool foundArc = false;

                for (const auto& arc : graph.getOutgoingArcs(from)) {
                    if (arc.to == to) {
                        result.total_distance_m += arc.distance_m;
                        result.total_time_ds += arc.travel_time_ds;
                        foundArc = true;
                        break;
                    }
                }

                if (!foundArc) {
                    std::cerr << "Route reconstruction error\n";
                    return {};
                }
            }

            return result;
        }


        if (fScore < gScore[current]) {
            continue;
        }

        if (fScore - gScore[current] != heuristic(current)) {
            continue;
        }

        for (const auto& arc : graph.getOutgoingArcs(current)) {
            uint64_t edgeCost =
                mode == CostMode::DISTANCE
                    ? arc.distance_m
                    : arc.travel_time_ds;

            if (gScore[current] > INF - edgeCost) {
                continue;
            }

            uint64_t tentativeG = gScore[current] + edgeCost;

            if (tentativeG < gScore[arc.to]) {
                parent[arc.to] = current;
                gScore[arc.to] = tentativeG;

                uint64_t h = heuristic(arc.to);

                if (tentativeG <= INF - h) {
                    openSet.push({tentativeG + h, arc.to});
                }
            }
        }
    }

    return result;
}

}
