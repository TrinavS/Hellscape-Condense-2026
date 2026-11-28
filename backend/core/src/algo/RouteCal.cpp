#include "RouteCal.hpp"
#include "CostCalculator.hpp"

// vehicle
#include "../vehicle/Vehicle.hpp"

// delivery
#include "../delivery/Delivery.hpp"

// std
#include <vector>
#include <limits>
#include <cmath>

namespace algo {
    std::vector<RouteStop> RouteCal::optimize(const vehicle::Vehicle& vehicle, const std::vector<delivery::Delivery*>& deliveries) const {
        std::vector<RouteStop> route;
        if (deliveries.empty()) return route;

        CostCalculator calculator;

        std::vector<bool> pickedUp(deliveries.size(), false);
        std::vector<bool> completed(deliveries.size(), false);

        int completedCount = 0;
        int totalStops = static_cast<int>(deliveries.size()) * 2;

        types::Position currentPosition = vehicle.getPosition();

        while (completedCount < totalStops) {

            double minCost = std::numeric_limits<double>::infinity();
            int bestIndex = -1;
            types::StopType bestType = types::StopType::Pickup;

            for (int i = 0; i < static_cast<int>(deliveries.size()); i++) {

                delivery::Delivery* delivery = deliveries[i];

                if (!delivery || completed[i]) continue;

                // Check pickup if it hasn't happened yet
                if (!pickedUp[i]) {
                    double cost = calculator.calculateDistance(
                        currentPosition,
                        delivery->getPickup()
                    );

                    if (cost < minCost) {
                        minCost = cost;
                        bestIndex = i;
                        bestType = types::StopType::Pickup;
                    }
                }
                else {
                    // Drop-off is allowed only after pickup
                    double cost = calculator.calculateDistance(
                        currentPosition,
                        delivery->getDrop()
                    );

                    if (cost < minCost) {
                        minCost = cost;
                        bestIndex = i;
                        bestType = types::StopType::Dropoff;
                    }
                }
            }

            if (bestIndex == -1) break;

            delivery::Delivery* selected = deliveries[bestIndex];

            route.emplace_back(
                selected->getDeliveryId(),
                bestType
            );

            if (bestType == types::StopType::Pickup) {
                pickedUp[bestIndex] = true;
            }
            else {
                completed[bestIndex] = true;
                completedCount += 2;
            }

            currentPosition = (bestType == types::StopType::Pickup)
                ? selected->getPickup()
                : selected->getDrop();
        }

        return route;
    }
}