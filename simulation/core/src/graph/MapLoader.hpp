#pragma once

#include <string>
#include <vector>
#include <cstdint>
#include "../models/Node.hpp"
#include "../models/Arc.hpp"

namespace graph {

struct MapHeader {
    uint32_t city_count;
    uint32_t route_count;
    uint32_t node_count;
    uint32_t arc_count;

    uint64_t city_offset;
    uint64_t route_offset;
    uint64_t node_offset;
    uint64_t arc_offset;
    uint64_t file_size;
};

class MapLoader {
public:
    bool load(
        const std::string& filepath,
        std::vector<models::Node>& nodes,
        std::vector<models::Arc>& arcs
    );

private:
    bool validateHeader(const std::vector<uint8_t>& data);
    bool loadHeader(const std::vector<uint8_t>& data, MapHeader& header);
};

}