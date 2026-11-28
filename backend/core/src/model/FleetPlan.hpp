#pragma once

// std
#include <vector>

// algo
#include "../algo/RouteStop.hpp"
#include "../algo/Assignment.hpp"

namespace types{
    struct VehicleRoute {
        int vehicleId;
        std::vector<algo::RouteStop> stops;
    };

    struct FleetPlan {
        std::vector<algo::Assignment> assignments;
        std::vector<VehicleRoute> routes;
    };
}