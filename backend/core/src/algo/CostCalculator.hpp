#pragma once

#include "../vehicle/Vehicle.hpp"
#include "../delivery/Delivery.hpp"
#include <functional>
#include <utility>

namespace algo
{
    class CostCalculator
    {
    public:
        struct PreparedPosition {
            types::Position original;
            double latitudeRadians;
            double longitudeRadians;
            double cosineLatitude;
        };

        // Road-distance providers (for example OSRM) can be injected later
        // without changing assignment or route optimization.
        using DistanceHook = std::function<double(
            const types::Position&, const types::Position&)>;

        CostCalculator() = default;
        explicit CostCalculator(DistanceHook hook) : distanceHook{std::move(hook)} {}
        PreparedPosition prepare(const types::Position& position) const;
        double calculateDistance(const PreparedPosition& from, const PreparedPosition& to) const;
        double calculateDistance(const types::Position& from, const types::Position& to) const;

    private:
        DistanceHook distanceHook;
    };
}
