// This uses straight line GPS and not like the roads one
// this is basically a distance calculator along with basic checks
// JAI SMP
// Haversine formula is used here
// this is basic implemntation
// isko update marna hai yaad rakhna

#include "CostCalculator.hpp"
#include <cmath>
#include <limits>

namespace algo
{
    double CostCalculator::calculateCost(const vehicle::Vehicle& vehicle, const delivery::Delivery& delivery){
        if (vehicle.getStatus() != types::Status::AVAILABLE) // not available
            return std::numeric_limits<double>::infinity();
        if (vehicle.getCapacity() < delivery.getWeight()) // no more weight
            return std::numeric_limits<double>::infinity();

        constexpr double EARTH_RADIUS = 6371.0;
        constexpr double PI = 3.14159265358979323846;

        auto toRadians = [](double degrees)
        {
            return degrees * PI / 180.0;
        };

        double lat1 = toRadians(vehicle.getPosition().getLatitude());
        double lon1 = toRadians(vehicle.getPosition().getLongitude());

        double lat2 = toRadians(delivery.getPickup().getLatitude());
        double lon2 = toRadians(delivery.getPickup().getLongitude());

        double dLat = lat2 - lat1;
        double dLon = lon2 - lon1;

        double a = std::pow(std::sin(dLat / 2), 2) +
                   std::cos(lat1) * std::cos(lat2) *
                   std::pow(std::sin(dLon / 2), 2);

        double c = 2 * std::atan2(std::sqrt(a), std::sqrt(1 - a));
        double distance = EARTH_RADIUS * c;
        return distance;
    }
}
