#pragma once

// types
#include "../model/Fuel.hpp"
#include "../model/LicenseType.hpp"
#include "../model/Position.hpp"
#include "../model/Status.hpp"

// std
#include <stdexcept>

namespace vehicle
{
    class Vehicle
    {
        private:
            int id;
            double capacity, maxCapacity;
            types::Status status;
            types::Position pos;
            types::LicenseType requiredLicenseType;
        public:
            Vehicle(int id, double capacity, double maxCapacity,
                types::Status status, types::Position pos,
                types::LicenseType requiredLicenseType = types::LicenseType::HMV)
                : id{id}, capacity{capacity}, maxCapacity{maxCapacity},
                status{status}, pos{pos},
                requiredLicenseType{requiredLicenseType} {}
            
            // getters
            types::Status getStatus() const { return status; }
            types::Position getPosition() const { return pos; }
            int getId() const { return id; }
            
            double getCapacity() const { return capacity; }
            double getMaxCapacity() const {return maxCapacity; }
            types::LicenseType getRequiredLicenseType() const { return requiredLicenseType; }

            // setter
            void setCapacity(double capacity) {
                if(capacity > maxCapacity) throw std::logic_error("capacity > Max Capacity");
                if(capacity < 0) throw std::logic_error("capacity < 0");
                this->capacity = capacity; 
            }

    };
} // namespace vehicle
