#pragma once

#include "Assignment.hpp"
#include "AssignmentSolver.hpp"
#include "CostCalculator.hpp"
#include "../model/FleetPlan.hpp"
#include <cstddef>
#include <limits>
#include <memory>
#include <vector>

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

class AssignmentCal {
public:
    explicit AssignmentCal(
        std::shared_ptr<const IAssignmentSolver> solver = {},
        CostCalculator distanceCalculator = CostCalculator{},
        std::size_t maxRounds = std::numeric_limits<std::size_t>::max());

    std::vector<Assignment> optimize(const std::vector<vehicle::Vehicle*>& vehicles, const std::vector<delivery::Delivery*>& deliveries) const;
    std::vector<Assignment> optimize(const std::vector<vehicle::Vehicle*>& vehicles,
                                     const std::vector<delivery::Delivery*>& deliveries,
                                     const std::vector<driver::Driver*>& drivers) const;
    types::FleetPlan optimizePlan(const std::vector<vehicle::Vehicle*>& vehicles,
                                  const std::vector<delivery::Delivery*>& deliveries) const;
    types::FleetPlan optimizePlan(const std::vector<vehicle::Vehicle*>& vehicles,
                                  const std::vector<delivery::Delivery*>& deliveries,
                                  const std::vector<driver::Driver*>& drivers) const;

private:
    types::FleetPlan optimizePlanInternal(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries,
        const std::vector<driver::Driver*>* drivers) const;
    void assignDrivers(const std::vector<vehicle::Vehicle*>& vehicles,
                       types::FleetPlan& plan,
                       const std::vector<driver::Driver*>& drivers) const;

    std::shared_ptr<const IAssignmentSolver> solver;
    CostCalculator distanceCalculator;
    std::size_t maxRounds;
};

}
