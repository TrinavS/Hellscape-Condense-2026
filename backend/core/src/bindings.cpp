#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include <limits>
#include <stdexcept>

#include "algo/FleetManagement.hpp"
#include "algo/Assignment.hpp"
#include "algo/AssignmentSolver.hpp"
#include "algo/RouteStop.hpp"

#include "vehicle/Vehicle.hpp"
#include "delivery/Delivery.hpp"
#include "driver/Driver.hpp"

#include "model/Position.hpp"
#include "model/Status.hpp"
#include "model/Priority.hpp"
#include "model/DeliveryStatus.hpp"
#include "model/StopType.hpp"
#include "model/DriverStatus.hpp"
#include "model/LicenseType.hpp"
#include "model/FleetPlan.hpp"

namespace py = pybind11;

PYBIND11_MODULE(fleet_engine, m) {

    m.doc() = "C++ Fleet Optimization Engine";

    // Position
    py::class_<types::Position>(m, "Position")
        .def(py::init([](double latitude, double longitude) {
            return types::Position{latitude, longitude};
        }))
        .def_readwrite("latitude", &types::Position::latitude)
        .def_readwrite("longitude", &types::Position::longitude);

    // Enums
    py::enum_<types::Status>(m, "Status")
        .value("MAINTAINANCE", types::Status::MAINTAINANCE)
        .value("AVAILABLE", types::Status::AVAILABLE)
        .value("ON_DELIVERY", types::Status::ON_DELIVERY);

    py::enum_<types::Priority>(m, "Priority")
        .value("LOW", types::Priority::Low)
        .value("MEDIUM", types::Priority::Medium)
        .value("HIGH", types::Priority::High)
        .value("URGENT", types::Priority::Urgent);

    py::enum_<types::DeliveryStatus>(m, "DeliveryStatus")
        .value("PENDING", types::DeliveryStatus::Pending)
        .value("ASSIGNED", types::DeliveryStatus::Assigned)
        .value("PICKED_UP", types::DeliveryStatus::PickedUp)
        .value("IN_TRANSIT", types::DeliveryStatus::InTransit)
        .value("DELIVERED", types::DeliveryStatus::Delivered)
        .value("CANCELLED", types::DeliveryStatus::Cancelled);

    py::enum_<types::StopType>(m, "StopType")
        .value("PICKUP", types::StopType::Pickup)
        .value("DROPOFF", types::StopType::Dropoff);

    py::enum_<types::DriverStatus>(m, "DriverStatus")
        .value("AVAILABLE", types::DriverStatus::AVAILABLE)
        .value("ON_TRIP", types::DriverStatus::ON_TRIP)
        .value("SUSPENDED", types::DriverStatus::SUSPENDED)
        .value("ON_LEAVE", types::DriverStatus::ON_LEAVE);

    py::enum_<types::LicenseType>(m, "LicenseType")
        .value("LMV", types::LicenseType::LMV)
        .value("HMV", types::LicenseType::HMV)
        .value("TRANS", types::LicenseType::TRANS)
        .value("MCWG", types::LicenseType::MCWG);

    // Vehicle
    py::class_<vehicle::Vehicle>(m, "Vehicle")
        .def(py::init([](int id,
                         double capacity,
                         double maxCapacity,
                         types::Status status,
                         types::Position position,
                         types::LicenseType requiredLicenseType) {
            return vehicle::Vehicle(
                id, capacity, maxCapacity, status, position, requiredLicenseType);
        }),
        py::arg("id"),
        py::arg("capacity"),
        py::arg("max_capacity"),
        py::arg("status"),
        py::arg("position"),
        py::arg("required_license_type") = types::LicenseType::HMV)
        .def("get_id", &vehicle::Vehicle::getId)
        .def("get_capacity", &vehicle::Vehicle::getCapacity)
        .def("get_max_capacity", &vehicle::Vehicle::getMaxCapacity)
        .def("get_status", &vehicle::Vehicle::getStatus)
        .def("get_position", &vehicle::Vehicle::getPosition)
        .def("get_required_license_type", &vehicle::Vehicle::getRequiredLicenseType)
        .def("set_capacity", &vehicle::Vehicle::setCapacity);

    // Driver
    py::class_<driver::Driver>(m, "Driver")
        .def(py::init<int, types::DriverStatus, types::LicenseType, int>())
        .def("get_id", &driver::Driver::getId)
        .def("get_status", &driver::Driver::getStatus)
        .def("get_license_type", &driver::Driver::getLicenseType)
        .def("get_experience_years", &driver::Driver::getExperienceYears);

    // Delivery
    py::class_<delivery::Delivery>(m, "Delivery")
        .def(py::init<
            int,
            types::Position,
            types::Position,
            double,
            types::Priority,
            types::DeliveryStatus,
            int,
            long
        >())
        .def("get_delivery_id", &delivery::Delivery::getDeliveryId)
        .def("get_pickup", &delivery::Delivery::getPickup)
        .def("get_drop", &delivery::Delivery::getDrop)
        .def("get_weight", &delivery::Delivery::getWeight)
        .def("get_priority", &delivery::Delivery::getPriority)
        .def("get_status", &delivery::Delivery::getDeliveryStatus)
        .def("get_assigned_vehicle_id", &delivery::Delivery::givenVehicleID)
        .def("get_estimated_time", &delivery::Delivery::getEstimatedTime)
        .def("get_remaining_time", &delivery::Delivery::getRemainingTime)
        .def("set_status", &delivery::Delivery::setDeliveryStatus)
        .def("set_remaining_time", &delivery::Delivery::setRemainingTime);

    // Assignment
    py::class_<algo::Assignment>(m, "Assignment")
        .def(py::init<int, int>())
        .def("get_vehicle_id", &algo::Assignment::getVehicleId)
        .def("get_delivery_id", &algo::Assignment::getDeliveryId);

    // DriverAssignment
    py::class_<algo::DriverAssignment>(m, "DriverAssignment")
        .def(py::init<int, int>())
        .def("get_vehicle_id", &algo::DriverAssignment::getVehicleId)
        .def("get_driver_id", &algo::DriverAssignment::getDriverId);

    // RouteStop
    py::class_<algo::RouteStop>(m, "RouteStop")
        .def(py::init<int, types::StopType>())
        .def("get_delivery_id", &algo::RouteStop::getDeliveryId)
        .def("get_type", &algo::RouteStop::getType);

    // VehicleRoute
    py::class_<types::VehicleRoute>(m, "VehicleRoute")
        .def_readonly("vehicle_id", &types::VehicleRoute::vehicleId)
        .def_readonly("driver_id", &types::VehicleRoute::driverId)
        .def_readonly("stops", &types::VehicleRoute::stops);

    // FleetPlan
    py::class_<types::FleetPlan>(m, "FleetPlan")
        .def_readonly("assignments", &types::FleetPlan::assignments)
        .def_readonly("driver_assignments", &types::FleetPlan::driverAssignments)
        .def_readonly("routes", &types::FleetPlan::routes)
        .def_readonly("unassigned", &types::FleetPlan::unassigned);

    py::class_<types::UnassignedDelivery>(m, "UnassignedDelivery")
        .def_readonly("delivery_id", &types::UnassignedDelivery::deliveryId)
        .def_readonly("reason", &types::UnassignedDelivery::reason);

    // FleetManagement
    py::class_<algo::FleetManagement>(m, "FleetManagement")
        .def(py::init<>())
        .def(py::init([](std::size_t maxAssignmentRounds) {
            return algo::FleetManagement(
                algo::CostCalculator{}, {}, maxAssignmentRounds);
        }), py::arg("max_assignment_rounds"))
        .def("optimize",
             static_cast<types::FleetPlan (algo::FleetManagement::*)(
                 const std::vector<vehicle::Vehicle*>&,
                 const std::vector<delivery::Delivery*>&) const>(
                 &algo::FleetManagement::optimize),
             py::call_guard<py::gil_scoped_release>())
        .def("optimize",
             static_cast<types::FleetPlan (algo::FleetManagement::*)(
                 const std::vector<vehicle::Vehicle*>&,
                 const std::vector<delivery::Delivery*>&,
                 const std::vector<driver::Driver*>&) const>(
                 &algo::FleetManagement::optimize),
             py::call_guard<py::gil_scoped_release>());

    // Additive test hook for comparing the native rectangular solver against
    // reference linear-assignment implementations from Python.
    m.def("solve_assignment_matrix",
        [](const std::vector<std::vector<double>>& matrix, double unassignedPenalty) {
            const std::size_t rows = matrix.size();
            const std::size_t columns = rows == 0 ? 0 : matrix.front().size();
            if (rows != 0 && columns > std::numeric_limits<std::size_t>::max() / rows)
                throw std::invalid_argument("assignment cost matrix dimensions overflow");
            std::vector<double> flattened;
            flattened.reserve(rows * columns);
            for (const auto& row : matrix) {
                if (row.size() != columns)
                    throw std::invalid_argument("assignment cost matrix must be rectangular");
                flattened.insert(flattened.end(), row.begin(), row.end());
            }
            return algo::LapjvAssignmentSolver{}.solve(
                flattened, rows, columns, unassignedPenalty);
        },
        py::arg("cost_matrix"),
        py::arg("unassigned_penalty") = 1.0e9);
}
