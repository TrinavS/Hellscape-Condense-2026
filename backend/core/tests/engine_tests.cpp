#include "algo/AssignmentCal.hpp"
#include "algo/AssignmentSolver.hpp"
#include "algo/CostCalculator.hpp"
#include "algo/FleetManagement.hpp"
#include "algo/IRouteOptimizer.hpp"
#include "algo/RouteCal.hpp"
#include "delivery/Delivery.hpp"
#include "model/DeliveryStatus.hpp"
#include "model/Priority.hpp"
#include "model/Status.hpp"
#include "vehicle/Vehicle.hpp"

#include <cassert>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <limits>
#include <map>
#include <functional>
#include <memory>
#include <random>
#include <vector>

namespace {
    class EmptyRouteOptimizer final : public algo::IRouteOptimizer {
    public:
        std::vector<algo::RouteStop> optimize(
            const vehicle::Vehicle&,
            const std::vector<delivery::Delivery*>&) const override {
            ++calls;
            return {};
        }

        mutable int calls = 0;
    };
}

int main() {
    algo::LapjvAssignmentSolver optimal;
    algo::GreedyAssignmentSolver greedy;

    // A greedy first choice costs 101; the global optimum costs 4.
    const std::vector<double> comparisonCosts{1.0, 2.0, 2.0, 100.0};
    const auto optimalMatch = optimal.solve(comparisonCosts, 2, 2, 1.0e9);
    const auto greedyMatch = greedy.solve(comparisonCosts, 2, 2, 1.0e9);
    auto totalCost = [](const std::vector<int>& match, const std::vector<double>& costs, int width) {
        double total = 0.0;
        for (std::size_t row = 0; row < match.size(); ++row)
            if (match[row] >= 0) total += costs[row * static_cast<std::size_t>(width) + match[row]];
        return total;
    };
    assert(totalCost(optimalMatch, comparisonCosts, 2) == 4.0);
    assert(totalCost(greedyMatch, comparisonCosts, 2) == 101.0);

    // Rectangular input: only two of three requests can be matched.
    const std::vector<double> rectangular{4.0, 1.0, 2.0, 0.0, 3.0, 2.0};
    const auto rectangularMatch = optimal.solve(rectangular, 3, 2, 100.0);
    int matched = 0;
    double rectangularTotal = 0.0;
    for (std::size_t row = 0; row < rectangularMatch.size(); ++row) {
        if (rectangularMatch[row] < 0) continue;
        ++matched;
        rectangularTotal += rectangular[row * 2 + rectangularMatch[row]];
    }
    assert(matched == 2);
    assert(rectangularTotal == 3.0);

    const double infinity = std::numeric_limits<double>::infinity();
    const auto infeasible = optimal.solve({1.0, infinity, infinity, infinity}, 2, 2, 100.0);
    assert(infeasible[0] == 0);
    assert(infeasible[1] == -1);
    const auto finiteInfeasible = optimal.solve({1.0, 1.0e15}, 1, 2, 100.0);
    assert(finiteInfeasible[0] == 0);

    // Cross-check small rectangular matrices against exhaustive enumeration,
    // including forbidden edges and dummy/unassigned choices.
    std::mt19937 random(7301);
    std::uniform_real_distribution<double> randomCost(1.0, 99.0);
    for (int sample = 0; sample < 40; ++sample) {
        const std::size_t rows = 1 + static_cast<std::size_t>(random() % 4);
        const std::size_t columns = 1 + static_cast<std::size_t>(random() % 4);
        std::vector<double> matrix(rows * columns);
        for (auto& value : matrix)
            value = (random() % 5 == 0) ? infinity : randomCost(random);

        double exhaustiveBest = 1.0e9;
        std::vector<bool> used(columns, false);
        std::function<void(std::size_t, double)> search = [&](std::size_t row, double total) {
            if (row == rows) {
                exhaustiveBest = std::min(exhaustiveBest, total);
                return;
            }
            search(row + 1, total + 100.0);
            for (std::size_t column = 0; column < columns; ++column) {
                const double value = matrix[row * columns + column];
                if (used[column] || !std::isfinite(value)) continue;
                used[column] = true;
                search(row + 1, total + value);
                used[column] = false;
            }
        };
        search(0, 0.0);

        const auto assignment = optimal.solve(matrix, rows, columns, 100.0);
        double solverTotal = 0.0;
        for (std::size_t row = 0; row < rows; ++row) {
            if (assignment[row] < 0) solverTotal += 100.0;
            else solverTotal += matrix[row * columns + static_cast<std::size_t>(assignment[row])];
        }
        if (std::abs(solverTotal - exhaustiveBest) >= 1.0e-9) {
            std::cerr << "solver mismatch sample=" << sample << " rows=" << rows
                      << " columns=" << columns << " expected=" << exhaustiveBest
                      << " actual=" << solverTotal << "\n";
            for (std::size_t row = 0; row < rows; ++row) {
                for (std::size_t column = 0; column < columns; ++column)
                    std::cerr << matrix[row * columns + column] << ' ';
                std::cerr << " => " << assignment[row] << '\n';
            }
        }
        assert(std::abs(solverTotal - exhaustiveBest) < 1.0e-9);
    }

    const algo::CostCalculator routedDistance;
    const types::Position samePoint{12.9716, 77.5946};
    assert(routedDistance.calculateDistance(samePoint, samePoint) == 0.0);
    const algo::CostCalculator roadHook([](const types::Position&, const types::Position&) {
        return 7.5;
    });
    assert(roadHook.calculateDistance(samePoint, types::Position{13.0, 77.7}) == 7.5);

    vehicle::Vehicle vehicleOne(7, 0.0, 10.0, types::Status::AVAILABLE, samePoint);
    delivery::Delivery first(11, types::Position{12.98, 77.60}, types::Position{13.00, 77.61},
        4.0, types::Priority::Medium, types::DeliveryStatus::Pending, -1, 0);
    delivery::Delivery second(12, types::Position{12.99, 77.62}, types::Position{13.01, 77.63},
        5.0, types::Priority::Medium, types::DeliveryStatus::Pending, -1, 0);
    algo::AssignmentCal assignmentCal;
    const auto plan = assignmentCal.optimizePlan({&vehicleOne}, {&first, &second});
    assert(plan.assignments.size() == 2);
    assert(plan.unassigned.empty());

    delivery::Delivery tooHeavy(13, samePoint, types::Position{13.02, 77.65},
        12.0, types::Priority::High, types::DeliveryStatus::Pending, -1, 0);
    const auto capacityPlan = assignmentCal.optimizePlan({&vehicleOne}, {&tooHeavy});
    assert(capacityPlan.assignments.empty());
    assert(capacityPlan.unassigned.size() == 1);
    assert(capacityPlan.unassigned.front().reason == "CAPACITY");
    const auto emptyFleetPlan = assignmentCal.optimizePlan({}, {&first});
    assert(emptyFleetPlan.unassigned.size() == 1);
    assert(emptyFleetPlan.unassigned.front().reason == "NO_VEHICLE_IN_RANGE");
    algo::AssignmentCal zeroRoundCal({}, algo::CostCalculator{}, 0);
    const auto roundLimitedPlan = zeroRoundCal.optimizePlan({&vehicleOne}, {&first});
    assert(roundLimitedPlan.assignments.empty());
    assert(roundLimitedPlan.unassigned.front().reason == "MAX_ROUNDS");

    algo::RouteCal routeCal;
    const auto route = routeCal.optimize(vehicleOne, {&first, &second});
    assert(route.size() == 4);
    std::map<int, int> pickupIndex;
    std::map<int, int> dropoffIndex;
    for (std::size_t i = 0; i < route.size(); ++i) {
        const int id = route[i].getDeliveryId();
        if (route[i].getType() == types::StopType::Pickup) pickupIndex[id] = static_cast<int>(i);
        else dropoffIndex[id] = static_cast<int>(i);
    }
    assert(pickupIndex.at(11) < dropoffIndex.at(11));
    assert(pickupIndex.at(12) < dropoffIndex.at(12));

    // The management pipeline depends on the route interface, so another
    // implementation can replace RouteCal without changing the pipeline.
    auto routeStub = std::make_shared<EmptyRouteOptimizer>();
    algo::FleetManagement fleetManager(algo::CostCalculator{}, routeStub);
    const auto injectedRoutePlan = fleetManager.optimize({&vehicleOne}, {&first});
    assert(routeStub->calls == 1);
    assert(injectedRoutePlan.routes.size() == 1);

    std::cout << "C++ fleet engine checks passed\n";
    return 0;
}
