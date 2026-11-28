#pragma once

#include "Assignment.hpp"
#include "RouteStop.hpp"

// std
#include <vector>

// types
#include "../model/FleetPlan.hpp"

namespace vehicle {
    class Vehicle;
}

namespace delivery {
    class Delivery;
}

namespace algo {
    class FleetManagement {
    public:
        types::FleetPlan optimize(const std::vector<vehicle::Vehicle*>& vehicles, const std::vector<delivery::Delivery*>& deliveries) const;
    };
}