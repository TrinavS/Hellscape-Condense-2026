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
    double CostCalculator::calculateDistance(const types::Position& from, const types::Position& to) const {
        constexpr double EARTH_RADIUS = 6371.0;
        constexpr double PI = 3.14159265358979323846;

        auto toRadians = [](double degrees)
        {
            return degrees * PI / 180.0;
        };

        double lat1 = toRadians(from.getLatitude());
        double lon1 = toRadians(from.getLongitude());

        double lat2 = toRadians(to.getLatitude());
        double lon2 = toRadians(to.getLongitude());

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
