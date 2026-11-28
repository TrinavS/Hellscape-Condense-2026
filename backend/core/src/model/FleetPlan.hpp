#pragma once

// std
#include <vector>
#include <string>

// algo
#include "../algo/RouteStop.hpp"
#include "../algo/Assignment.hpp"

namespace types{
    struct VehicleRoute {
        int vehicleId;
        std::vector<algo::RouteStop> stops;
    };

    struct UnassignedDelivery {
        int deliveryId;
        std::string reason;
    };

    struct FleetPlan {
        std::vector<algo::Assignment> assignments;
        std::vector<VehicleRoute> routes;
        std::vector<UnassignedDelivery> unassigned;
    };
}
