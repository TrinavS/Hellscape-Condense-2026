#pragma once

#include <unordered_map>
#include <memory>
#include "Vehicle.hpp"

namespace vehicle
{
    class VehicleManager
    {
    private:
        std::unordered_map<int, std::unique_ptr<Vehicle>> vehicles;
        // id, Vehicle

    public:
        bool addVehicle(std::unique_ptr<Vehicle> vehicle);

        // getters
        Vehicle* getVehicle(int id);
        bool removeVehicle(int id);

        // setters
        bool updateCapacity(int id, double capacity);
        int getVehicleCount() const;
    };
}