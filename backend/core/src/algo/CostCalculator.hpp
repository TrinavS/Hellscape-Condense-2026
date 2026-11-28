#pragma once

#include "../vehicle/Vehicle.hpp"
#include "../delivery/Delivery.hpp"

namespace algo
{
    class CostCalculator
    {
    public:
        double calculateCost(const vehicle::Vehicle& vehicle, const delivery::Delivery& delivery);
    };
}