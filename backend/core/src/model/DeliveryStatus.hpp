#pragma once

namespace types
{
    enum class DeliveryStatus
    {
        Pending,
        Assigned,
        PickedUp,
        InTransit,
        Delivered,
        Cancelled
    };
}