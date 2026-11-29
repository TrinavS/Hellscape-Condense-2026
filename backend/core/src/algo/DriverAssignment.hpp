#pragma once

namespace algo {

class DriverAssignment {
private:
    int vehicleId;
    int driverId;

public:
    DriverAssignment(int vehicleId, int driverId)
    : vehicleId{vehicleId}, driverId{driverId} {};

    int getVehicleId() const { return vehicleId; }
    int getDriverId() const { return driverId; }
};

}
