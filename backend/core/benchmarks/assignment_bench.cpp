#include "algo/AssignmentSolver.hpp"

#include <algorithm>
#include <chrono>
#include <iomanip>
#include <iostream>
#include <random>
#include <vector>

namespace {
    double matchedCost(const std::vector<int>& assignment,
                       const std::vector<double>& costs,
                       std::size_t columns) {
        double total = 0.0;
        for (std::size_t row = 0; row < assignment.size(); ++row) {
            if (assignment[row] >= 0)
                total += costs[row * columns + static_cast<std::size_t>(assignment[row])];
        }
        return total;
    }

    double median(std::vector<double> samples) {
        std::sort(samples.begin(), samples.end());
        return samples[samples.size() / 2];
    }
}

int main() {
    constexpr std::size_t columns = 24; // Representative bounded candidate set K.
    constexpr int repetitions = 5;
    std::mt19937 generator(2026);
    std::uniform_real_distribution<double> distanceKm(0.1, 500.0);
    algo::LapjvAssignmentSolver optimal;
    algo::GreedyAssignmentSolver greedy;

    std::cout << "requests,candidates,lapjv_ms,greedy_ms,lapjv_cost,greedy_cost\n";
    for (const std::size_t rows : {8U, 16U, 24U, 48U}) {
        std::vector<double> costs(rows * columns);
        for (auto& value : costs) value = distanceKm(generator);
        std::vector<double> optimalTimes;
        std::vector<double> greedyTimes;
        std::vector<int> optimalResult;
        std::vector<int> greedyResult;

        for (int run = 0; run < repetitions; ++run) {
            auto start = std::chrono::steady_clock::now();
            optimalResult = optimal.solve(costs, rows, columns, 1.0e9);
            auto stop = std::chrono::steady_clock::now();
            optimalTimes.push_back(std::chrono::duration<double, std::milli>(stop - start).count());

            start = std::chrono::steady_clock::now();
            greedyResult = greedy.solve(costs, rows, columns, 1.0e9);
            stop = std::chrono::steady_clock::now();
            greedyTimes.push_back(std::chrono::duration<double, std::milli>(stop - start).count());
        }

        std::cout << rows << ',' << columns << ','
                  << std::fixed << std::setprecision(4)
                  << median(optimalTimes) << ',' << median(greedyTimes) << ','
                  << matchedCost(optimalResult, costs, columns) << ','
                  << matchedCost(greedyResult, costs, columns) << '\n';
    }
}
