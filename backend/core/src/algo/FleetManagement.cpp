#include "FleetManagement.hpp"
#include "AssignmentCal.hpp"
#include "RouteCal.hpp"

// vehicle
#include "../vehicle/Vehicle.hpp"

// delivery
#include "../delivery/Delivery.hpp"

// std
#include <unordered_map>

namespace algo {
    types::FleetPlan FleetManagement::optimize(const std::vector<vehicle::Vehicle*>& vehicles, const std::vector<delivery::Delivery*>& deliveries) const {

        types::FleetPlan plan;
        AssignmentCal assignmentOptimizer;
        RouteCal routeCalculator;

        // give deliveries to vehicles
        plan.assignments = assignmentOptimizer.optimize(vehicles, deliveries);

        // grouping assigned deliveries by vehicle
        std::unordered_map<int, std::vector<delivery::Delivery*>> vehicleDeliveries;

        for (const auto& assignment : plan.assignments) {
            int vehicleId = assignment.getVehicleId();
            int deliveryId = assignment.getDeliveryId();

            for (auto* delivery : deliveries) {
                if (delivery && delivery->getDeliveryId() == deliveryId) {
                    vehicleDeliveries[vehicleId].push_back(delivery);
                    break;
                }
            }
        }

        // optimize each vehicle's route
        for (auto* vehicle : vehicles) {
            if (!vehicle) continue;

            auto it = vehicleDeliveries.find(vehicle->getId());

            if (it == vehicleDeliveries.end()) continue;

            types::VehicleRoute route;
            route.vehicleId = vehicle->getId();
            route.stops = routeCalculator.optimize(*vehicle, it->second);

            plan.routes.push_back(std::move(route));
        }
        return plan;
    }

}