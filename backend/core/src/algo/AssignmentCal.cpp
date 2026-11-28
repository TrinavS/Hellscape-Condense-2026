#include "AssignmentCal.hpp"
#include "CostCalculator.hpp"

// vehicle
#include "../vehicle/Vehicle.hpp"

// delivery
#include "../delivery/Delivery.hpp"

// std
#include <vector>
#include <cmath>
#include <limits>
#include <algorithm>


// Basically we build a matrix here
// uske baad Hungarian Algorithm use karte hai
// rest no inference for this

// made it take multiple orders therefore the entire implementation changed

namespace algo {
    std::vector<Assignment> AssignmentCal::optimize(const std::vector<vehicle::Vehicle*>& vehicles, const std::vector<delivery::Delivery*>& deliveries) const {

        std::vector<Assignment> assignments;

        if (vehicles.empty() || deliveries.empty()) return assignments;

        CostCalculator calculator;

        std::vector<double> currentLoad;
        currentLoad.reserve(vehicles.size());

        for (auto* vehicle : vehicles) {
            currentLoad.push_back(
                vehicle ? vehicle->getCapacity() : 0.0
            );
        }

        std::vector<int> order;

        for (int i = 0; i < static_cast<int>(deliveries.size()); i++) {
            if (deliveries[i])
                order.push_back(i);
        }

        // Assign heavier deliveries first
        std::sort(order.begin(), order.end(),
            [&](int a, int b) {
                return deliveries[a]->getWeight() >
                    deliveries[b]->getWeight();
            }
        );

        for (int deliveryIndex : order) {

            auto* delivery = deliveries[deliveryIndex];

            double minCost = std::numeric_limits<double>::infinity();
            int bestVehicle = -1;

            for (int i = 0; i < static_cast<int>(vehicles.size()); i++) {

                auto* vehicle = vehicles[i];

                if (!vehicle ||
                    vehicle->getStatus() != types::Status::AVAILABLE)
                    continue;

                if (currentLoad[i] + delivery->getWeight()
                    > vehicle->getMaxCapacity()) 
                    continue;

                double distance = calculator.calculateDistance(
                    vehicle->getPosition(),
                    delivery->getPickup()
                );

                if (distance < minCost) {
                    minCost = distance;
                    bestVehicle = i;
                }
            }

            if (bestVehicle == -1) continue;

            assignments.emplace_back(
                vehicles[bestVehicle]->getId(),
                delivery->getDeliveryId()
            );
            currentLoad[bestVehicle] += delivery->getWeight();
        }
        return assignments;
    }
}