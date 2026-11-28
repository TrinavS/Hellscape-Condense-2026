#pragma once

#include "Assignment.hpp"
#include <vector>

namespace vehicle {
    class Vehicle;
}

namespace delivery {
    class Delivery;
}

namespace algo {
    class AssignmentOptimizer {
    public:
        std::vector<Assignment> optimize(const std::vector<vehicle::Vehicle*>& vehicles, const std::vector<delivery::Delivery*>& deliveries) const;
    };
}