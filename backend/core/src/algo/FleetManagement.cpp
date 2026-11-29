#include "FleetManagement.hpp"
#include "AssignmentCal.hpp"
#include "RouteCal.hpp"

// vehicle
#include "../vehicle/Vehicle.hpp"

// delivery
#include "../delivery/Delivery.hpp"

// driver
#include "../driver/Driver.hpp"

// std
#include <memory>
#include <utility>
#include <unordered_map>

namespace algo {
    FleetManagement::FleetManagement(
        CostCalculator calculator,
        std::shared_ptr<const IRouteOptimizer> injectedRouteOptimizer,
        std::size_t assignmentRounds)
        : distanceCalculator{std::move(calculator)},
          routeOptimizer{injectedRouteOptimizer
              ? std::move(injectedRouteOptimizer)
              : std::make_shared<RouteCal>(distanceCalculator)},
          maxAssignmentRounds{assignmentRounds} {}

    types::FleetPlan FleetManagement::optimize(const std::vector<vehicle::Vehicle*>& vehicles, const std::vector<delivery::Delivery*>& deliveries) const {
        return optimizeInternal(vehicles, deliveries, nullptr);
    }

    types::FleetPlan FleetManagement::optimize(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries,
        const std::vector<driver::Driver*>& drivers) const {
        return optimizeInternal(vehicles, deliveries, &drivers);
    }

    types::FleetPlan FleetManagement::optimizeInternal(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries,
        const std::vector<driver::Driver*>* drivers) const {

        types::FleetPlan plan;
        AssignmentCal assignmentOptimizer({}, distanceCalculator, maxAssignmentRounds);

        // give deliveries to vehicles
        plan = drivers
            ? assignmentOptimizer.optimizePlan(vehicles, deliveries, *drivers)
            : assignmentOptimizer.optimizePlan(vehicles, deliveries);

        std::unordered_map<int, int> driverByVehicle;
        for (const auto& driverAssignment : plan.driverAssignments)
            driverByVehicle[driverAssignment.getVehicleId()] = driverAssignment.getDriverId();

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
            const auto driverIt = driverByVehicle.find(vehicle->getId());
            route.driverId = driverIt == driverByVehicle.end() ? -1 : driverIt->second;
            route.stops = routeOptimizer->optimize(*vehicle, it->second);

            plan.routes.push_back(std::move(route));
        }
        return plan;
    }

}
