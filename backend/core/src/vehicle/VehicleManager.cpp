#include "VehicleManager.hpp"
#include "Vehicle.hpp"

// std
#include <iostream>
#include <memory>
#include <stdexcept>

bool vehicle::VehicleManager::addVehicle(std::unique_ptr<Vehicle> vehicle){
    if(!vehicle) return false;

    int id = vehicle->getId();

    return vehicles.emplace(id, std::move(vehicle)).second;
}

// getters
vehicle::Vehicle* vehicle::VehicleManager::getVehicle(int id){
    auto it = vehicles.find(id);
    if (it == vehicles.end()) return nullptr;
    return it->second.get();
}

bool vehicle::VehicleManager::removeVehicle(int id){
    return vehicles.erase(id) > 0;
}

// setters
bool vehicle::VehicleManager::updateCapacity(int id, double capacity){
    Vehicle *v = getVehicle(id);
    if(!v) return false;
    try{
        v->setCapacity(capacity);
    } catch(const std::logic_error& e){
        std::cerr << e.what() << std::endl;
        return false;
    }
    return true;
}
int vehicle::VehicleManager::getVehicleCount() const {
    return static_cast<int>(vehicles.size());
}
