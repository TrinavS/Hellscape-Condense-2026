#pragma once
#include <cstdint>

namespace models {
    struct Arc {
        uint32_t to;
        uint32_t distance_m;
        uint32_t travel_time_ds;

        uint16_t speed_kph;

        uint8_t road_class;
        uint8_t flags;

        uint16_t route_id;
        uint16_t reserved;
    };
}