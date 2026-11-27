
#include "DeliveryManager.hpp"

namespace delivery
{
    bool DeliveryManager::addDelivery(std::unique_ptr<Delivery> delivery)
    {
        if (!delivery) return false;
        int id = delivery->getDeliveryId();
        return deliveries.emplace(id, std::move(delivery)).second;
    }

    Delivery* DeliveryManager::getDelivery(int id)
    {
        auto it = deliveries.find(id);
        if (it == deliveries.end()) return nullptr;
        return it->second.get();
    }

    bool DeliveryManager::removeDelivery(int id)
    {
        return deliveries.erase(id) > 0;
    }

    bool DeliveryManager::updateDeliveryStatus( int id, types::DeliveryStatus status)
    {
        Delivery* delivery = getDelivery(id);

        if (!delivery) return false;

        delivery->setDeliveryStatus(status);
        return true;
    }

    bool DeliveryManager::updateRemainingTime(int id, long seconds)
    {
        Delivery* delivery = getDelivery(id);
        if (!delivery || seconds < 0) return false;

        delivery->setRemainingTime(seconds);
        return true;
    }

    int DeliveryManager::getDeliveryCount() const
    {
        return static_cast<int>(deliveries.size());
    }
}
