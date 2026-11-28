#include "AssignmentSolver.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <stdexcept>

namespace algo {
    namespace {
        constexpr double SOLVER_INFINITY = 1.0e30;

        void validateMatrix(const std::vector<double>& costs,
                            std::size_t rows,
                            std::size_t columns) {
            if (rows != 0 && columns > std::numeric_limits<std::size_t>::max() / rows)
                throw std::invalid_argument("assignment matrix dimensions overflow");
            if (costs.size() != rows * columns)
                throw std::invalid_argument("assignment matrix size does not match dimensions");
        }
    }

    std::vector<int> LapjvAssignmentSolver::solve(
        const std::vector<double>& costs,
        std::size_t rows,
        std::size_t columns,
        double unassignedPenalty) const {
        validateMatrix(costs, rows, columns);
        if (!(unassignedPenalty > 0.0) || !std::isfinite(unassignedPenalty) ||
            unassignedPenalty >= SOLVER_INFINITY)
            throw std::invalid_argument("unassigned penalty must be finite, positive, and below solver infinity");

        std::vector<int> result(rows, -1);
        if (rows == 0 || columns == 0) return result;

        bool hasForbiddenEdge = false;
        for (const double value : costs) {
            if (!std::isfinite(value) || value >= unassignedPenalty) {
                hasForbiddenEdge = true;
                break;
            }
        }
        // Dense fully-feasible matrices need dummies only when requests exceed
        // vehicles. Sparse matrices get one dummy per row so a forbidden edge
        // can never force the solver to sacrifice a cheaper feasible match.
        const std::size_t dummyColumns = hasForbiddenEdge
            ? rows : (rows > columns ? rows - columns : 0);
        if (columns > std::numeric_limits<std::size_t>::max() - dummyColumns)
            throw std::invalid_argument("padded assignment column count overflows");
        const std::size_t solverColumns = columns + dummyColumns;
        if (solverColumns != 0 && rows > std::numeric_limits<std::size_t>::max() / solverColumns)
            throw std::invalid_argument("padded assignment matrix dimensions overflow");
        std::vector<double> matrix(rows * solverColumns, unassignedPenalty);
        for (std::size_t row = 0; row < rows; ++row) {
            for (std::size_t column = 0; column < columns; ++column) {
                const double value = costs[row * columns + column];
                matrix[row * solverColumns + column] =
                    std::isfinite(value) && value < unassignedPenalty
                        ? value : SOLVER_INFINITY;
            }
        }

        // Rectangular primal-dual shortest augmenting paths (LAPJV family).
        // Dense time is O(n²m), where n is requests and m is candidate vehicles
        // plus dummies. Unlike row-by-row greedy, augmenting paths can reassign
        // earlier choices to reach the global minimum assignment cost.
        std::vector<double> rowPotential(rows + 1, 0.0);
        std::vector<double> columnPotential(solverColumns + 1, 0.0);
        std::vector<std::size_t> columnMatch(solverColumns + 1, 0);
        std::vector<std::size_t> predecessor(solverColumns + 1, 0);

        for (std::size_t row = 1; row <= rows; ++row) {
            columnMatch[0] = row;
            std::size_t currentColumn = 0;
            std::vector<double> minReducedCost(solverColumns + 1, SOLVER_INFINITY);
            std::vector<bool> used(solverColumns + 1, false);

            do {
                used[currentColumn] = true;
                const std::size_t currentRow = columnMatch[currentColumn];
                double delta = SOLVER_INFINITY;
                std::size_t nextColumn = 0;

                for (std::size_t column = 1; column <= solverColumns; ++column) {
                    if (used[column]) continue;
                    const double reduced = matrix[(currentRow - 1) * solverColumns + (column - 1)]
                        - rowPotential[currentRow] - columnPotential[column];
                    if (reduced < minReducedCost[column]) {
                        minReducedCost[column] = reduced;
                        predecessor[column] = currentColumn;
                    }
                    if (minReducedCost[column] < delta) {
                        delta = minReducedCost[column];
                        nextColumn = column;
                    }
                }

                if (nextColumn == 0 || !std::isfinite(delta)) break;
                for (std::size_t column = 0; column <= solverColumns; ++column) {
                    if (used[column]) {
                        rowPotential[columnMatch[column]] += delta;
                        columnPotential[column] -= delta;
                    } else if (column != 0) {
                        minReducedCost[column] -= delta;
                    }
                }
                currentColumn = nextColumn;
            } while (columnMatch[currentColumn] != 0);

            if (currentColumn == 0) continue;
            do {
                const std::size_t previousColumn = predecessor[currentColumn];
                columnMatch[currentColumn] = columnMatch[previousColumn];
                currentColumn = previousColumn;
            } while (currentColumn != 0);
        }

        for (std::size_t column = 1; column <= solverColumns; ++column) {
            const std::size_t row = columnMatch[column];
            if (row == 0 || column > columns) continue;
            const double assignedCost = matrix[(row - 1) * solverColumns + (column - 1)];
            if (assignedCost < unassignedPenalty)
                result[row - 1] = static_cast<int>(column - 1);
        }
        return result;
    }

    std::vector<int> GreedyAssignmentSolver::solve(
        const std::vector<double>& costs,
        std::size_t rows,
        std::size_t columns,
        double unassignedPenalty) const {
        validateMatrix(costs, rows, columns);
        if (!(unassignedPenalty > 0.0) || !std::isfinite(unassignedPenalty))
            throw std::invalid_argument("unassigned penalty must be finite and positive");
        std::vector<int> result(rows, -1);
        std::vector<bool> used(columns, false);

        for (std::size_t row = 0; row < rows; ++row) {
            double bestCost = unassignedPenalty;
            int bestColumn = -1;
            for (std::size_t column = 0; column < columns; ++column) {
                const double cost = costs[row * columns + column];
                if (!used[column] && std::isfinite(cost) && cost < bestCost) {
                    bestCost = cost;
                    bestColumn = static_cast<int>(column);
                }
            }
            result[row] = bestColumn;
            if (bestColumn >= 0) used[static_cast<std::size_t>(bestColumn)] = true;
        }
        return result;
    }
}
