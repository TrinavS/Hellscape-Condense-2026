#include "AssignmentCal.hpp"

#include "../driver/Driver.hpp"
#include "../vehicle/Vehicle.hpp"
#include "../delivery/Delivery.hpp"

#include <algorithm>
#include <limits>
#include <numeric>
#include <stdexcept>
#include <unordered_map>
#include <unordered_set>
#include <utility>

namespace algo {
    namespace {
        constexpr double INFEASIBLE_COST = 1.0e15;
        constexpr double UNASSIGNED_PENALTY = 1.0e9;
        constexpr double DRIVER_UNASSIGNED_PENALTY = 1.0e14;
        // A one-delivery difference must outweigh all experience weighting in
        // a backend batch (at most 200 requests). This still leaves every
        // compatible edge far below the driver-unassigned penalty.
        constexpr double DRIVER_DELIVERY_PRIORITY_WEIGHT = 5.0e7;

        bool licenseAllows(types::LicenseType required, types::LicenseType held) {
            switch (required) {
                case types::LicenseType::LMV:
                    return held == types::LicenseType::LMV ||
                           held == types::LicenseType::HMV ||
                           held == types::LicenseType::TRANS;
                case types::LicenseType::HMV:
                    return held == types::LicenseType::HMV ||
                           held == types::LicenseType::TRANS;
                case types::LicenseType::TRANS:
                    return held == types::LicenseType::TRANS;
                case types::LicenseType::MCWG:
                    return held == types::LicenseType::MCWG;
            }
            return false;
        }
    }

    AssignmentCal::AssignmentCal(
        std::shared_ptr<const IAssignmentSolver> assignmentSolver,
        CostCalculator calculator,
        std::size_t assignmentMaxRounds)
        : solver{assignmentSolver ? std::move(assignmentSolver)
                                  : std::make_shared<LapjvAssignmentSolver>()},
          distanceCalculator{std::move(calculator)},
          maxRounds{assignmentMaxRounds} {}

    std::vector<Assignment> AssignmentCal::optimize(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries) const {
        return optimizePlan(vehicles, deliveries).assignments;
    }

    std::vector<Assignment> AssignmentCal::optimize(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries,
        const std::vector<driver::Driver*>& drivers) const {
        return optimizePlan(vehicles, deliveries, drivers).assignments;
    }

    types::FleetPlan AssignmentCal::optimizePlan(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries) const {
        return optimizePlanInternal(vehicles, deliveries, nullptr);
    }

    types::FleetPlan AssignmentCal::optimizePlan(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries,
        const std::vector<driver::Driver*>& drivers) const {
        return optimizePlanInternal(vehicles, deliveries, &drivers);
    }

    types::FleetPlan AssignmentCal::optimizePlanInternal(
        const std::vector<vehicle::Vehicle*>& vehicles,
        const std::vector<delivery::Delivery*>& deliveries,
        const std::vector<driver::Driver*>* drivers) const {
        types::FleetPlan result;
        std::vector<std::size_t> remaining;
        remaining.reserve(deliveries.size());
        for (std::size_t i = 0; i < deliveries.size(); ++i)
            if (deliveries[i]) remaining.push_back(i);

        // Preserve the existing heavy-first behavior for the greedy baseline.
        std::stable_sort(remaining.begin(), remaining.end(), [&](std::size_t lhs, std::size_t rhs) {
            return deliveries[lhs]->getWeight() > deliveries[rhs]->getWeight();
        });

        std::vector<double> currentLoad(vehicles.size(), 0.0);
        std::vector<CostCalculator::PreparedPosition> vehiclePositions;
        vehiclePositions.reserve(vehicles.size());
        for (std::size_t i = 0; i < vehicles.size(); ++i) {
            if (vehicles[i]) {
                currentLoad[i] = vehicles[i]->getCapacity();
                vehiclePositions.push_back(distanceCalculator.prepare(vehicles[i]->getPosition()));
            } else {
                vehiclePositions.push_back(distanceCalculator.prepare(types::Position{0.0, 0.0}));
            }
        }
        std::vector<CostCalculator::PreparedPosition> pickups;
        pickups.reserve(deliveries.size());
        for (const auto* delivery : deliveries) {
            pickups.push_back(delivery
                ? distanceCalculator.prepare(delivery->getPickup())
                : distanceCalculator.prepare(types::Position{0.0, 0.0}));
        }

        // Cache the dense delivery-by-candidate pickup distances once. Capacity
        // changes between rounds, but GPS distances do not.
        if (!vehicles.empty() && deliveries.size() >
            std::numeric_limits<std::size_t>::max() / vehicles.size())
            throw std::length_error("delivery-by-vehicle cost matrix is too large");
        std::vector<double> pickupDistances(deliveries.size() * vehicles.size(), INFEASIBLE_COST);
        for (std::size_t deliveryIndex = 0; deliveryIndex < deliveries.size(); ++deliveryIndex) {
            if (!deliveries[deliveryIndex]) continue;
            for (std::size_t vehicleIndex = 0; vehicleIndex < vehicles.size(); ++vehicleIndex) {
                const auto* vehicle = vehicles[vehicleIndex];
                if (!vehicle || vehicle->getStatus() != types::Status::AVAILABLE) continue;
                pickupDistances[deliveryIndex * vehicles.size() + vehicleIndex] =
                    distanceCalculator.calculateDistance(vehiclePositions[vehicleIndex], pickups[deliveryIndex]);
            }
        }

        // A vehicle may receive multiple deliveries. Each optimal round is a
        // one-to-one assignment; loads are updated and the remaining requests
        // are solved again. This costs more than greedy per round but minimizes
        // pickup distance for each round while respecting accumulated capacity.
        std::size_t rounds = 0;
        while (!remaining.empty() && !vehicles.empty() && rounds < maxRounds) {
            ++rounds;
            const std::size_t rowCount = remaining.size();
            const std::size_t columnCount = vehicles.size();
            std::vector<double> costs(rowCount * columnCount, INFEASIBLE_COST);

            for (std::size_t row = 0; row < rowCount; ++row) {
                const auto deliveryIndex = remaining[row];
                const auto* delivery = deliveries[deliveryIndex];
                for (std::size_t column = 0; column < columnCount; ++column) {
                    const auto* vehicle = vehicles[column];
                    if (!vehicle || vehicle->getStatus() != types::Status::AVAILABLE) continue;
                    if (currentLoad[column] + delivery->getWeight() > vehicle->getMaxCapacity()) continue;
                    costs[row * columnCount + column] =
                        pickupDistances[deliveryIndex * columnCount + column];
                }
            }

            const auto selectedColumns = solver->solve(
                costs, rowCount, columnCount, UNASSIGNED_PENALTY);
            std::vector<bool> assigned(rowCount, false);
            std::size_t assignedCount = 0;
            for (std::size_t row = 0; row < selectedColumns.size(); ++row) {
                const int selected = selectedColumns[row];
                if (selected < 0 || static_cast<std::size_t>(selected) >= columnCount) continue;
                const std::size_t column = static_cast<std::size_t>(selected);
                const auto* vehicle = vehicles[column];
                const auto* delivery = deliveries[remaining[row]];
                if (!vehicle || costs[row * columnCount + column] >= UNASSIGNED_PENALTY) continue;

                result.assignments.emplace_back(vehicle->getId(), delivery->getDeliveryId());
                currentLoad[column] += delivery->getWeight();
                assigned[row] = true;
                ++assignedCount;
            }
            if (assignedCount == 0) break;

            std::vector<std::size_t> nextRound;
            nextRound.reserve(rowCount - assignedCount);
            for (std::size_t row = 0; row < rowCount; ++row)
                if (!assigned[row]) nextRound.push_back(remaining[row]);
            remaining.swap(nextRound);
        }

        for (const auto deliveryIndex : remaining) {
            const auto* delivery = deliveries[deliveryIndex];
            bool anyAvailableVehicle = false;
            bool anyCapacity = false;
            for (std::size_t i = 0; i < vehicles.size(); ++i) {
                const auto* vehicle = vehicles[i];
                if (!vehicle || vehicle->getStatus() != types::Status::AVAILABLE) continue;
                anyAvailableVehicle = true;
                if (currentLoad[i] + delivery->getWeight() <= vehicle->getMaxCapacity()) {
                    anyCapacity = true;
                    break;
                }
            }
            const char* reason = !anyAvailableVehicle
                ? "NO_VEHICLE_IN_RANGE"
                : !anyCapacity
                    ? "CAPACITY"
                    : rounds >= maxRounds
                        ? "MAX_ROUNDS"
                        : "NO_FEASIBLE_ASSIGNMENT";
            result.unassigned.push_back({delivery->getDeliveryId(), reason});
        }

        if (drivers != nullptr)
            assignDrivers(vehicles, result, *drivers);
        return result;
    }

    void AssignmentCal::assignDrivers(
        const std::vector<vehicle::Vehicle*>& vehicles,
        types::FleetPlan& plan,
        const std::vector<driver::Driver*>& drivers) const {
        if (plan.assignments.empty()) return;

        std::unordered_map<int, std::size_t> deliveryCount;
        for (const auto& assignment : plan.assignments)
            ++deliveryCount[assignment.getVehicleId()];

        std::vector<int> usedVehicles;
        usedVehicles.reserve(deliveryCount.size());
        for (const auto* vehicle : vehicles) {
            if (!vehicle) continue;
            if (deliveryCount.count(vehicle->getId()) != 0)
                usedVehicles.push_back(vehicle->getId());
        }
        // Defensive: an assignment should always reference one of the supplied
        // vehicles, but keep the driver pass self-contained if it does not.
        for (const auto& entry : deliveryCount) {
            if (std::find(usedVehicles.begin(), usedVehicles.end(), entry.first) ==
                usedVehicles.end())
                usedVehicles.push_back(entry.first);
        }
        if (usedVehicles.empty()) return;

        std::unordered_map<int, types::LicenseType> requiredLicense;
        for (const auto* vehicle : vehicles) {
            if (vehicle)
                requiredLicense[vehicle->getId()] = vehicle->getRequiredLicenseType();
        }

        std::vector<driver::Driver*> availableDrivers;
        availableDrivers.reserve(drivers.size());
        for (auto* candidate : drivers) {
            if (candidate && candidate->getStatus() == types::DriverStatus::AVAILABLE)
                availableDrivers.push_back(candidate);
        }

        std::unordered_set<int> vehiclesWithoutDriver;
        std::vector<DriverAssignment> driverAssignments;

        if (availableDrivers.empty()) {
            vehiclesWithoutDriver.insert(usedVehicles.begin(), usedVehicles.end());
        } else {
            std::size_t maxDeliveries = 0;
            int maxExperience = 0;
            for (const int vehicleId : usedVehicles)
                maxDeliveries = std::max(maxDeliveries, deliveryCount[vehicleId]);
            for (const auto* candidate : availableDrivers)
                maxExperience = std::max(
                    maxExperience, std::max(0, std::min(candidate->getExperienceYears(), 1000)));

            const std::size_t rowCount = usedVehicles.size();
            const std::size_t columnCount = availableDrivers.size();
            std::vector<double> costs(rowCount * columnCount, INFEASIBLE_COST);

            for (std::size_t row = 0; row < rowCount; ++row) {
                const int vehicleId = usedVehicles[row];
                const auto licenseIt = requiredLicense.find(vehicleId);
                const types::LicenseType required = licenseIt == requiredLicense.end()
                    ? types::LicenseType::HMV
                    : licenseIt->second;
                // Prefer keeping trucks that carry more deliveries, then prefer
                // more experienced drivers, especially on those busier trucks.
                // The delivery term dominates the full experience range.
                const double deliveryCost =
                    static_cast<double>(maxDeliveries - deliveryCount[vehicleId]) *
                    DRIVER_DELIVERY_PRIORITY_WEIGHT;

                for (std::size_t column = 0; column < columnCount; ++column) {
                    const auto* candidate = availableDrivers[column];
                    if (!licenseAllows(required, candidate->getLicenseType())) continue;
                    const int experience =
                        std::max(0, std::min(candidate->getExperienceYears(), 1000));
                    const double experienceCost =
                        static_cast<double>(maxExperience - experience) *
                        static_cast<double>(deliveryCount[vehicleId] + 1);
                    costs[row * columnCount + column] =
                        deliveryCost + experienceCost;
                }
            }

            const auto selectedColumns = solver->solve(
                costs, rowCount, columnCount, DRIVER_UNASSIGNED_PENALTY);
            for (std::size_t row = 0; row < selectedColumns.size(); ++row) {
                const int selected = selectedColumns[row];
                if (selected < 0 || static_cast<std::size_t>(selected) >= columnCount) {
                    vehiclesWithoutDriver.insert(usedVehicles[row]);
                    continue;
                }
                if (costs[row * columnCount + static_cast<std::size_t>(selected)] >=
                    DRIVER_UNASSIGNED_PENALTY) {
                    vehiclesWithoutDriver.insert(usedVehicles[row]);
                    continue;
                }
                driverAssignments.emplace_back(
                    usedVehicles[row],
                    availableDrivers[static_cast<std::size_t>(selected)]->getId());
            }
        }

        if (!vehiclesWithoutDriver.empty()) {
            std::vector<Assignment> kept;
            kept.reserve(plan.assignments.size());
            for (const auto& assignment : plan.assignments) {
                if (vehiclesWithoutDriver.count(assignment.getVehicleId()) != 0) {
                    plan.unassigned.push_back({assignment.getDeliveryId(), "NO_DRIVER"});
                } else {
                    kept.push_back(assignment);
                }
            }
            plan.assignments.swap(kept);
        }
        plan.driverAssignments = std::move(driverAssignments);
    }
}
