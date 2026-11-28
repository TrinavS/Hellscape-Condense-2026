#pragma once

#include <vector>
#include "IRouteOptimizer.hpp"
#include "CostCalculator.hpp"
#include <utility>

// this is not a ROUTE FINDER
// sab padh lo not a route finder
// not a route finder

// This is basically where it says that after this delivery go here 
// go here then

// ABCD nodes hai
// toh A -> B -> C -> D
// jayega yeh decide karega
// it will not decide how will i go from
// A to B, it will say that it has to go
// from A to B then C aisa

// it will be for deeper understanding
// pickup A, pickup B, drop off A, pick up C, pick 
// up D drop off C, drop off B, drop off D
// iske liye mene Route Stop banaya hai
// jisse ki apan ye implement kar paaye

// aisa

namespace delivery {
    class Delivery;
}

namespace vehicle {
    class Vehicle;
}

// apan Nearest Neighbour Greedy vaala use kar rahe hai

// kuch aisa replace kar sakte hai for future
// ALNS (Adaptive Large Neighbourhood Search)
namespace algo {
    class RouteCal final : public IRouteOptimizer {
    public:
        explicit RouteCal(CostCalculator calculator = CostCalculator{})
            : distanceCalculator{std::move(calculator)} {}

        std::vector<RouteStop> optimize(
            const vehicle::Vehicle& vehicle,
            const std::vector<delivery::Delivery*>& deliveries
        ) const override;

    private:
        CostCalculator distanceCalculator;
    };
}
