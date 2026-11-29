#pragma once

#include "Assignment.hpp"
#include "RouteStop.hpp"
#include "CostCalculator.hpp"
#include "IRouteOptimizer.hpp"

// std
#include <vector>
#include <utility>
#include <cstddef>
#include <limits>
#include <memory>

// types
#include "../model/FleetPlan.hpp"

namespace vehicle {
    class Vehicle;
}

namespace delivery {
    class Delivery;
}

namespace driver {
    class Driver;
}

namespace algo {
    class FleetManagement {
    public:
        explicit FleetManagement(
            CostCalculator calculator = CostCalculator{},
            std::shared_ptr<const IRouteOptimizer> routeOptimizer = {},
            std::size_t maxAssignmentRounds = std::numeric_limits<std::size_t>::max());
        types::FleetPlan optimize(const std::vector<vehicle::Vehicle*>& vehicles, const std::vector<delivery::Delivery*>& deliveries) const;
        types::FleetPlan optimize(const std::vector<vehicle::Vehicle*>& vehicles,
                                  const std::vector<delivery::Delivery*>& deliveries,
                                  const std::vector<driver::Driver*>& drivers) const;

    private:
        types::FleetPlan optimizeInternal(
            const std::vector<vehicle::Vehicle*>& vehicles,
            const std::vector<delivery::Delivery*>& deliveries,
            const std::vector<driver::Driver*>* drivers) const;

        CostCalculator distanceCalculator;
        std::shared_ptr<const IRouteOptimizer> routeOptimizer;
        std::size_t maxAssignmentRounds;
    };
}
