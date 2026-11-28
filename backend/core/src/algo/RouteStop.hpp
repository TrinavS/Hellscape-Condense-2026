#pragma once

#include "../model/StopType.hpp"

// this basically makes a sequence of stops and contains 
// pick up and drop off for each

namespace algo {
    class RouteStop {
    private:
        int deliveryId;
        types::StopType type;

    public:
        RouteStop(int deliveryId, types::StopType type)
        : deliveryId{deliveryId}, type{type} {}

        int getDeliveryId() const { return deliveryId; }
        types::StopType getType() const { return type; }
    };
}