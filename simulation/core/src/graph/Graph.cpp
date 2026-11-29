#include <cmath>
#include <algorithm>
#include <limits>
#include <stdexcept>

#include "../graph/Graph.hpp"
#include "../graph/MapLoader.hpp"

#include <string>

namespace graph {

bool Graph::load(const std::string& filepath) {
    MapLoader loader;
    return loader.load(filepath, nodes, arcs);
}

const models::Node* Graph::getNode(uint32_t nodeId) const {
    if (nodeId >= nodes.size()) {
        return nullptr;
    }

    return &nodes[nodeId];
}

std::span<const models::Arc> Graph::getOutgoingArcs(uint32_t nodeId) const {
    if (nodeId >= nodes.size()) {
        return {};
    }

    const auto& node = nodes[nodeId];

    return std::span<const models::Arc>(
        arcs.data() + node.first_arc,
        node.arc_count
    );
}

size_t Graph::nodeCount() const {
    return nodes.size();
}

size_t Graph::arcCount() const {
    return arcs.size();
}
const models::Node* graph::Graph::findNearestNode(
    double latitude,
    double longitude
) const {

    if (!std::isfinite(latitude) || !std::isfinite(longitude) ||
        latitude < -90.0 || latitude > 90.0 ||
        longitude < -180.0 || longitude > 180.0) {
        throw std::invalid_argument("Invalid GPS coordinates");
    }

    constexpr double EARTH_RADIUS_KM = 6371.0;
    constexpr double PI = 3.14159265358979323846;

    const double lat1 = latitude * PI / 180.0;
    const double lon1 = longitude * PI / 180.0;

    double minDistance = std::numeric_limits<double>::max();
    const models::Node* nearest = nullptr;

    for (const auto& node : nodes) {
        const double lat2 = node.lat * PI / 180.0;
        const double lon2 = node.lng * PI / 180.0;

        const double dLat = lat2 - lat1;
        const double dLon = lon2 - lon1;

        const double sinLat = std::sin(dLat / 2.0);
        const double sinLon = std::sin(dLon / 2.0);

        double a =
            sinLat * sinLat +
            std::cos(lat1) * std::cos(lat2) *
            sinLon * sinLon;

        a = std::clamp(a, 0.0, 1.0);

        const double c = 2.0 * std::atan2(
            std::sqrt(a),
            std::sqrt(1.0 - a)
        );

        const double distance = EARTH_RADIUS_KM * c;

        if (distance < minDistance) {
            minDistance = distance;
            nearest = &node;
        }
    }

    return nearest;
}

}
