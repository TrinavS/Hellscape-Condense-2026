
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

}
