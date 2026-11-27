#pragma once

// types
#include "../model/Position.hpp"
#include "../model/Priority.hpp"
#include "../model/DeliveryStatus.hpp"

namespace delivery
{
    class Delivery{
        private:
            int id;
            types::Position pickup;
            types::Position drop;
            double weight;
            types::Priority priority;
            types::DeliveryStatus dStatus;
            int avID;

            long estimatedTime;
            long remainingTime;
            long deadline;

        public:
            Delivery(int id, types::Position pickup,
                types::Position drop, double weight,
                types::Priority priority, types::DeliveryStatus dStatus,
                int avID, long estimatedTime
            ) : id{id}, pickup{pickup}, drop{drop}, weight{weight},
            priority{priority}, dStatus{dStatus}, avID{avID},
            estimatedTime{estimatedTime}, remainingTime{estimatedTime} {}

        // getters
        int getDeliveryId() const { return id; }
        types::Position getPickup() const { return pickup; }
        types::Position getDrop() const { return drop; }
        double getWeight() const { return weight; }
        types::Priority getPriority() const { return priority; }
        types::DeliveryStatus getDeliveryStatus() const { return dStatus; }
        int givenVehicleID() const { return avID; }
        long getEstimatedTime() const { return estimatedTime; }
        long getRemainingTime() const { return remainingTime; }
        void setDeliveryStatus(types::DeliveryStatus status) { dStatus = status; }

        void setRemainingTime(long seconds){ remainingTime = seconds;}
    };
} // namespace delivery
