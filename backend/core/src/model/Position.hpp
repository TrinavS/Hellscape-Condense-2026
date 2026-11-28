#pragma once

namespace types
{
    struct Position{
        double latitude;
        double longitude;

        double getLongitude() const { return longitude; }
        double getLatitude() const { return latitude; }
    };
} // namespace types
