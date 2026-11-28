#pragma once

#include "RouteStop.hpp"

#include <vector>

namespace delivery {
    class Delivery;
}

namespace vehicle {
    class Vehicle;
}

namespace algo {
    // Route planning is replaceable independently of assignment and dispatch.
    class IRouteOptimizer {
    public:
        virtual ~IRouteOptimizer() = default;

        virtual std::vector<RouteStop> optimize(
            const vehicle::Vehicle& vehicle,
            const std::vector<delivery::Delivery*>& deliveries) const = 0;
    };
}
