
import datetime as dt
from flask import Blueprint, jsonify, request

from ..utils.permissions import role_required

from ..models.trip import Trip
from ..models.vehicle import Vehicle
from ..models.driver import Driver

dashboard_bp = Blueprint(
    "dashboard",
    __name__,
    url_prefix="/api/dashboard"
)


def _utc(value):
    if value.tzinfo is None:
        return value.replace(tzinfo=dt.timezone.utc)
    return value.astimezone(dt.timezone.utc)


def _daily_utilisation(trips, start, end, total_vehicles):
    if total_vehicles == 0 or end <= start:
        return 0

    vehicle_intervals = {}

    for trip in trips:
        trip_start = _utc(trip.started_at)
        trip_end = _utc(trip.completed_at) if trip.completed_at else end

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
            busy_hours += (
                interval_end - interval_start
            ).total_seconds() / 3600

    available_hours = (
        total_vehicles *
        (end - start).total_seconds() / 3600
    )

    return round((busy_hours / available_hours) * 100, 2)


def _calculate_performance(metric, period, now):
    today = now.replace(
        hour=0, minute=0, second=0, microsecond=0
    )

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

            if day_end <= day_start:
                value = 0

            elif metric == "utilisation":
                value = _daily_utilisation(
                    trips,
                    day_start,
                    day_end,
                    total_vehicles
                )

            else:
                value = sum(
                    1 for trip in trips
                    if day_start <= _utc(trip.started_at) < day_end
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
        round(
            ((average - previous_average) / previous_average) * 100,
            2
        )
        if previous_average else None
    )

    return {
        "metric": metric,
        "period": period,
        "average": round(average, 2),
        "previous_average": round(previous_average, 2),
        "change_percent": change,
        "data": current_data
    }


@dashboard_bp.get("/summary")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def dashboard_summary():
    total_vehicles = Vehicle.objects.count()
    available_vehicles = Vehicle.objects(status="AVAILABLE").count()

    total_drivers = Driver.objects.count()

    drivers_on_duty = Driver.objects(
        status__in=["AVAILABLE", "ON_TRIP"]
    ).count()

    drivers_on_leave = Driver.objects(status="ON_LEAVE").count()

    ongoing_trips = Trip.objects(status="ONGOING").count()
    scheduled_trips = Trip.objects(status="DRAFT").count()

    now = dt.datetime.now(dt.timezone.utc)

    utilisation = _calculate_performance(
        "utilisation", 7, now
    )

    return jsonify({
        "fleet": {
            "total": total_vehicles,
            "available": available_vehicles,
            "change_vs_last_month": None
        },
        "drivers": {
            "on_duty": drivers_on_duty,
            "total": total_drivers,
            "on_leave": drivers_on_leave,
            "change_vs_last_month": None
        },
        "trips": {
            "active": ongoing_trips + scheduled_trips,
            "in_progress": ongoing_trips,
            "scheduled": scheduled_trips
        },
        "utilisation": {
            "last_7_days": utilisation["average"],
            "change_percent": utilisation["change_percent"]
        }
    }), 200


@dashboard_bp.get("/fleet-performance")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def fleet_performance():
    metric = request.args.get("metric", "utilisation")
    period = request.args.get("period", 7, type=int)

    if metric not in ("utilisation", "trips"):
        return jsonify({
            "status": "failed",
            "message": "Invalid metric"
        }), 400

    if period not in (7, 30):
        return jsonify({
            "status": "failed",
            "message": "Period must be 7 or 30"
        }), 400

    now = dt.datetime.now(dt.timezone.utc)

    response = _calculate_performance(metric, period, now)

    if metric == "utilisation":
        response["healthy_range"] = {
            "min": 65,
            "max": 85
        }

    return jsonify(response), 200
