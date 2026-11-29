#pragma once
#include <cstdint>

namespace models {
    struct Node {
        double lat;
        double lng;

        uint32_t id;

        uint8_t city_id;
        uint8_t kind;

        uint16_t reserved;

        uint32_t first_arc;
        uint32_t arc_count;
    };
}