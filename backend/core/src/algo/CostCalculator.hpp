#pragma once

#include "../vehicle/Vehicle.hpp"
#include "../delivery/Delivery.hpp"

namespace algo
{
    class CostCalculator
    {
    public:
        double calculateDistance(const types::Position& from, const types::Position& to) const;
    };
}