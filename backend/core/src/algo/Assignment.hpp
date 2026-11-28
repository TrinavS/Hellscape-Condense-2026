#pragma once

namespace algo {

class Assignment {
private:
    int vehicleId;
    int deliveryId;

public:
    Assignment(int vehicleId, int deliveryId)
    : vehicleId{vehicleId}, deliveryId{deliveryId} {};

    int getVehicleId() const { return vehicleId; }
    int getDeliveryId() const { return deliveryId; }
};

}