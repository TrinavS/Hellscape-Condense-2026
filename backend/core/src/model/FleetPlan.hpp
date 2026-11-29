#pragma once

// std
#include <vector>
#include <string>

// algo
#include "../algo/RouteStop.hpp"
#include "../algo/Assignment.hpp"
#include "../algo/DriverAssignment.hpp"

namespace types{
    struct VehicleRoute {
        int vehicleId;
        int driverId = -1;
        std::vector<algo::RouteStop> stops;
    };

    struct UnassignedDelivery {
        int deliveryId;
        std::string reason;
    };

    struct FleetPlan {
        std::vector<algo::Assignment> assignments;
        std::vector<algo::DriverAssignment> driverAssignments;
        std::vector<VehicleRoute> routes;
        std::vector<UnassignedDelivery> unassigned;
    };
}
