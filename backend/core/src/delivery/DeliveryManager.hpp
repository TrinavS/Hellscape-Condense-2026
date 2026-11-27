#pragma once

#include <unordered_map>
#include <memory>
#include "Delivery.hpp"

namespace delivery
{
    class DeliveryManager
    {
    private:
        std::unordered_map<int, std::unique_ptr<Delivery>> deliveries;

    public:
        bool addDelivery(std::unique_ptr<Delivery> delivery);
        Delivery* getDelivery(int id);
        bool removeDelivery(int id);

        bool updateDeliveryStatus(int id, types::DeliveryStatus status);
        bool updateRemainingTime(int id, long seconds);

        int getDeliveryCount() const;
    };
}