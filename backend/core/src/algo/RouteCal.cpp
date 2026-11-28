#include "RouteCal.hpp"

#include "../vehicle/Vehicle.hpp"
#include "../delivery/Delivery.hpp"

#include <limits>

namespace algo {
    std::vector<RouteStop> RouteCal::optimize(
        const vehicle::Vehicle& vehicle,
        const std::vector<delivery::Delivery*>& deliveries) const {
        std::vector<RouteStop> route;
        if (deliveries.empty()) return route;

        // Prepare each stop once and build one contiguous stop-to-stop matrix.
        // Route selection then does O(1) work per distance lookup instead of
        // repeating trigonometry throughout the nearest-neighbour loop.
        std::vector<CostCalculator::PreparedPosition> stops;
        stops.reserve(1 + deliveries.size() * 2);
        stops.push_back(distanceCalculator.prepare(vehicle.getPosition()));
        for (const auto* delivery : deliveries) {
            stops.push_back(distanceCalculator.prepare(delivery->getPickup()));
            stops.push_back(distanceCalculator.prepare(delivery->getDrop()));
        }

        const std::size_t stopCount = stops.size();
        std::vector<double> distanceMatrix(stopCount * stopCount, 0.0);
        for (std::size_t from = 0; from < stopCount; ++from) {
            for (std::size_t to = 0; to < stopCount; ++to) {
                if (from != to) {
                    distanceMatrix[from * stopCount + to] = distanceCalculator.calculateDistance(
                        stops[from], stops[to]);
                }
            }
        }

        std::vector<bool> pickedUp(deliveries.size(), false);
        std::vector<bool> completed(deliveries.size(), false);
        std::size_t completedCount = 0;
        const std::size_t totalStops = deliveries.size() * 2;
        std::size_t currentStop = 0;
        double currentLoad = vehicle.getCapacity();

        while (completedCount < totalStops) {
            double minCost = std::numeric_limits<double>::infinity();
            std::size_t bestIndex = deliveries.size();
            types::StopType bestType = types::StopType::Pickup;

            for (std::size_t i = 0; i < deliveries.size(); ++i) {
                const auto* delivery = deliveries[i];
                if (!delivery || completed[i]) continue;

                if (!pickedUp[i]) {
                    if (currentLoad + delivery->getWeight() > vehicle.getMaxCapacity()) continue;
                    const double cost = distanceMatrix[currentStop * stopCount + 1 + i * 2];
                    if (cost < minCost) {
                        minCost = cost;
                        bestIndex = i;
                        bestType = types::StopType::Pickup;
                    }
                } else {
                    const double cost = distanceMatrix[currentStop * stopCount + 2 + i * 2];
                    if (cost < minCost) {
                        minCost = cost;
                        bestIndex = i;
                        bestType = types::StopType::Dropoff;
                    }
                }
            }

            if (bestIndex == deliveries.size()) break;
            const auto* selected = deliveries[bestIndex];
            route.emplace_back(selected->getDeliveryId(), bestType);

            if (bestType == types::StopType::Pickup) {
                pickedUp[bestIndex] = true;
                currentLoad += selected->getWeight();
                currentStop = 1 + bestIndex * 2;
            } else {
                completed[bestIndex] = true;
                completedCount += 2;
                currentLoad -= selected->getWeight();
                currentStop = 2 + bestIndex * 2;
            }
        }
        return route;
    }
}
