#pragma once

namespace types
{
    struct Position{
        double latitude;
        double longitude;

        double getLongitude(){ return longitude; }
        double getLatitude(){ return latitude; }
    };
} // namespace types
