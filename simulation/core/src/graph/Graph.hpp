
#pragma once

#include <vector>
#include <span>
#include "../models/Node.hpp"
#include "../models/Arc.hpp"

#include <cstdint>
#include <cstddef>
#include <string>

namespace graph {

class Graph {
public:
    bool load(const std::string& filepath);

    const models::Node* getNode(uint32_t nodeId) const;

    std::span<const models::Arc> getOutgoingArcs(uint32_t nodeId) const;

    size_t nodeCount() const;
    size_t arcCount() const;

private:
    std::vector<models::Node> nodes;
    std::vector<models::Arc> arcs;
};

}
