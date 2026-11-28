#include "CostCalculator.hpp"

#include <algorithm>
#include <cmath>

namespace algo {
    namespace {
        constexpr double EARTH_RADIUS_KM = 6371.0;
        constexpr double PI = 3.14159265358979323846;

        double haversine(const CostCalculator::PreparedPosition& from,
                         const CostCalculator::PreparedPosition& to) {
            const double dLat = to.latitudeRadians - from.latitudeRadians;
            const double dLon = to.longitudeRadians - from.longitudeRadians;
            const double sinLat = std::sin(dLat * 0.5);
            const double sinLon = std::sin(dLon * 0.5);
            const double a = sinLat * sinLat +
                from.cosineLatitude * to.cosineLatitude * sinLon * sinLon;
            const double boundedA = std::clamp(a, 0.0, 1.0);
            return EARTH_RADIUS_KM * 2.0 *
                std::atan2(std::sqrt(boundedA), std::sqrt(1.0 - boundedA));
        }
    }

    CostCalculator::PreparedPosition CostCalculator::prepare(
        const types::Position& position) const {
        const double latitude = position.getLatitude() * PI / 180.0;
        const double longitude = position.getLongitude() * PI / 180.0;
        return {position, latitude, longitude, std::cos(latitude)};
    }

    double CostCalculator::calculateDistance(
        const PreparedPosition& from, const PreparedPosition& to) const {
        if (distanceHook) return distanceHook(from.original, to.original);
        return haversine(from, to);
    }

    double CostCalculator::calculateDistance(
        const types::Position& from, const types::Position& to) const {
        return calculateDistance(prepare(from), prepare(to));
    }
}
