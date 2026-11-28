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


// Basically we build a matrix here
// uske baad Hungarian Algorithm use karte hai
// rest no inference for this


std::vector<algo::Assignment> algo::AssignmentOptimizer::optimize(
    const std::vector<vehicle::Vehicle*>& vehicles,
    const std::vector<delivery::Delivery*>& deliveries) const {

    std::vector<Assignment> assignments;

    int n = static_cast<int>(vehicles.size());
    int m = static_cast<int>(deliveries.size());

    if (n == 0 || m == 0) return assignments;

    constexpr double INF = 1e12;

    CostCalculator calculator;

    // Build cost matrix
    std::vector<std::vector<double>> cost(
        n, std::vector<double>(m, INF)
    );

    for (int i = 0; i < n; i++) {
        if (!vehicles[i]) continue;

        for (int j = 0; j < m; j++) {
            if (!deliveries[j]) continue;

            double value = calculator.calculateCost(
                *vehicles[i],
                *deliveries[j]
            );

            if (std::isfinite(value) && value >= 0)
                cost[i][j] = value;
        }
    }

    // Hungarian algorithm requires rows <= columns.
    bool transposed = n > m;

    int rows = transposed ? m : n;
    int cols = transposed ? n : m;

    std::vector<std::vector<double>> matrix(
        rows + 1, std::vector<double>(cols + 1, INF)
    );

    for (int i = 1; i <= rows; i++) {
        for (int j = 1; j <= cols; j++) {
            matrix[i][j] = transposed
                ? cost[j - 1][i - 1]
                : cost[i - 1][j - 1];
        }
    }

    // Hungarian algorithm
    std::vector<double> u(rows + 1), v(cols + 1);
    std::vector<int> p(cols + 1), way(cols + 1);

    for (int i = 1; i <= rows; i++) {
        p[0] = i;

        int j0 = 0;

        std::vector<double> minv(cols + 1, INF);
        std::vector<bool> used(cols + 1, false);

        do {
            used[j0] = true;

            int i0 = p[j0];
            double delta = INF;
            int j1 = 0;

            for (int j = 1; j <= cols; j++) {
                if (used[j]) continue;

                double current =
                    matrix[i0][j] - u[i0] - v[j];

                if (current < minv[j]) {
                    minv[j] = current;
                    way[j] = j0;
                }

                if (minv[j] < delta) {
                    delta = minv[j];
                    j1 = j;
                }
            }

            for (int j = 0; j <= cols; j++) {
                if (used[j]) {
                    u[p[j]] += delta;
                    v[j] -= delta;
                } else minv[j] -= delta;
            }

            j0 = j1;

        } while (p[j0] != 0);

        do {
            int j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
        } while (j0 != 0);
    }

    // Convert matched pairs into Assignment objects
    for (int j = 1; j <= cols; j++) {
        if (p[j] == 0) continue;

        int row = p[j] - 1;
        int col = j - 1;

        int vehicleIndex = transposed ? col : row;
        int deliveryIndex = transposed ? row : col;

        if (cost[vehicleIndex][deliveryIndex] >= INF / 2) continue;

        assignments.emplace_back(
            vehicles[vehicleIndex]->getId(),
            deliveries[deliveryIndex]->getDeliveryId()
        );
    }

    return assignments;
}