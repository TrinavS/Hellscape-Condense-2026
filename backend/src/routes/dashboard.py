import datetime as dt
from flask import Blueprint, jsonify, request

from ..models.trip import Trip
from ..models.vehicle import Vehicle

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


def _daily_utilisation(trips, start, end, total_vehicles):
    if total_vehicles == 0 or end <= start:
        return 0

    vehicle_intervals = {}

    for trip in trips:
        trip_start = trip.started_at
        trip_end = trip.completed_at or dt.datetime.now(dt.timezone.utc)

        overlap_start = max(trip_start, start)
        overlap_end = min(trip_end, end)

        if overlap_start < overlap_end:
            vehicle_intervals.setdefault(trip.vehicle_id, []).append(
                (overlap_start, overlap_end)
            )

    busy_hours = 0

    for intervals in vehicle_intervals.values():
        intervals.sort()
        merged = []

        for interval_start, interval_end in intervals:
            if merged and interval_start <= merged[-1][1]:
                merged[-1] = (
                    merged[-1][0],
                    max(merged[-1][1], interval_end)
                )
            else:
                merged.append((interval_start, interval_end))

        for interval_start, interval_end in merged:
            busy_hours += (interval_end - interval_start).total_seconds() / 3600

    available_hours = total_vehicles * (end - start).total_seconds() / 3600

    return round((busy_hours / available_hours) * 100, 2)


@dashboard_bp.get("/fleet-performance")
def fleet_performance():
    metric = request.args.get("metric", "utilisation")
    period = request.args.get("period", 7, type=int)

    if metric not in ("utilisation", "trips"):
        return jsonify({"status": "failed", "message": "Invalid metric"}), 400

    if period not in (7, 30):
        return jsonify({"status": "failed", "message": "Period must be 7 or 30"}), 400

    now = dt.datetime.now(dt.timezone.utc)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)

    current_start = today - dt.timedelta(days=period - 1)
    previous_start = current_start - dt.timedelta(days=period)

    total_vehicles = Vehicle.objects.count()

    trips = list(Trip.objects(
        status__in=["ONGOING", "COMPLETED"],
        started_at__ne=None,
        started_at__lt=now
    ))

    def calculate(start, days):
        values = []

        for i in range(days):
            day_start = start + dt.timedelta(days=i)
            day_end = min(day_start + dt.timedelta(days=1), now)

            if metric == "utilisation":
                value = _daily_utilisation(
                    trips, day_start, day_end, total_vehicles
                )
            else:
                value = sum(
                    1 for trip in trips
                    if day_start <= trip.started_at < day_end
                )

            values.append({
                "date": day_start.strftime("%Y-%m-%d"),
                "value": value
            })

        return values

    current_data = calculate(current_start, period)
    previous_data = calculate(previous_start, period)

    average = sum(x["value"] for x in current_data) / period
    previous_average = sum(x["value"] for x in previous_data) / period

    change = (
        round(((average - previous_average) / previous_average) * 100, 2)
        if previous_average else None
    )

    response = {
        "metric": metric,
        "period": period,
        "average": round(average, 2),
        "change_percent": change,
        "data": current_data
    }

    if metric == "utilisation":
        response["healthy_range"] = {
            "min": 65,
            "max": 85
        }

    return jsonify(response), 200
