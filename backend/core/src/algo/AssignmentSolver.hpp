#pragma once

#include <cstddef>
#include <vector>

namespace algo {
    class IAssignmentSolver {
    public:
        virtual ~IAssignmentSolver() = default;

        // Returns one column per row; -1 represents an unassigned row.
        virtual std::vector<int> solve(const std::vector<double>& rowMajorCosts,
                                       std::size_t rows,
                                       std::size_t columns,
                                       double unassignedPenalty) const = 0;
    };

    // Rectangular shortest-augmenting-path linear assignment solver.
    class LapjvAssignmentSolver final : public IAssignmentSolver {
    public:
        std::vector<int> solve(const std::vector<double>& rowMajorCosts,
                               std::size_t rows,
                               std::size_t columns,
                               double unassignedPenalty) const override;
    };

    // Kept as a baseline for benchmarks and behavior comparisons.
    class GreedyAssignmentSolver final : public IAssignmentSolver {
    public:
        std::vector<int> solve(const std::vector<double>& rowMajorCosts,
                               std::size_t rows,
                               std::size_t columns,
                               double unassignedPenalty) const override;
    };
}
