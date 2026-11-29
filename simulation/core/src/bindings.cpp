#include <pybind11/pybind11.h>
#include <pybind11/stl.h>

#include "graph/Graph.hpp"
#include "algorithm/Astar.hpp"

#include <stdexcept>
#include <string>

namespace py = pybind11;

class RoutingEngine {
public:
    bool loadMap(const std::string& filepath) {
        return graph.load(filepath);
    }

    py::dict findRoute(
        uint32_t start,
        uint32_t goal,
        const std::string& mode
    ) {
        algorithms::CostMode costMode;

        if (mode == "DISTANCE") {
            costMode = algorithms::CostMode::DISTANCE;
        } else if (mode == "TIME") {
            costMode = algorithms::CostMode::TRAVEL_TIME;
        } else {
            throw std::invalid_argument("Invalid routing mode");
        }

        algorithms::AStar astar;
        auto result = astar.findPath(graph, start, goal, costMode);

        py::dict response;

        response["found"] = result.found();
        response["path"] = result.path;
        response["coordinates"] = result.coordinates;
        response["distance_km"] = result.total_distance_m / 1000.0;
        response["travel_time_minutes"] = result.total_time_ds / 600.0;
        response["total_cost"] = result.total_cost;

        return response;
    }

    size_t nodeCount() const {
        return graph.nodeCount();
    }

    size_t arcCount() const {
        return graph.arcCount();
    }
    py::dict findNearestNode(double latitude, double longitude) const {

        const auto* node = graph.findNearestNode(latitude, longitude);

        py::dict response;

        if (!node) {
            response["found"] = false;
            return response;
        }

        response["found"] = true;
        response["node_id"] = node->id;
        response["latitude"] = node->lat;
        response["longitude"] = node->lng;

        return response;
    }

private:
    graph::Graph graph;
};

PYBIND11_MODULE(routing_engine, m) {
    py::class_<RoutingEngine>(m, "RoutingEngine")
        .def(py::init<>())
        .def("load_map", &RoutingEngine::loadMap)
        .def("find_route", &RoutingEngine::findRoute)
        .def_property_readonly("node_count", &RoutingEngine::nodeCount)
        .def_property_readonly("arc_count", &RoutingEngine::arcCount);
}
