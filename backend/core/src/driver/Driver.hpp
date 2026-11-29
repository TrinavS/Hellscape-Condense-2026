#pragma once

// types
#include "../model/DriverStatus.hpp"
#include "../model/LicenseType.hpp"

namespace driver
{
    class Driver
    {
        private:
            int id;
            types::DriverStatus status;
            types::LicenseType licenseType;
            int experienceYears;

        public:
            Driver(int id, types::DriverStatus status,
                types::LicenseType licenseType, int experienceYears)
                : id{id}, status{status}, licenseType{licenseType},
                experienceYears{experienceYears} {}

            // getters
            int getId() const { return id; }
            types::DriverStatus getStatus() const { return status; }
            types::LicenseType getLicenseType() const { return licenseType; }
            int getExperienceYears() const { return experienceYears; }
    };
} // namespace driver
