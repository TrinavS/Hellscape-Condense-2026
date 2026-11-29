
import datetime as dt
from flask import Blueprint, jsonify, request

from ..utils.permissions import role_required

from ..models.trip import Trip
from ..models.vehicle import Vehicle
from ..models.driver import Driver
from ..models.vehicle_telemetry import VehicleTelemetry
from ..models.dispatch_request import DispatchRequest
from ..models.maintainance import Maintenance
from ..services.fatigue_service import get_fatigue_summary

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

    # Only the requested window is needed, and trip route geometry is never used
    # here, so project it out to keep per-request memory bounded.
    trips = list(Trip.objects(
        status__in=["ONGOING", "COMPLETED"],
        started_at__ne=None,
        started_at__gte=previous_start,
        started_at__lt=now
    ).only("vehicle_id", "started_at", "completed_at"))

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


@dashboard_bp.get("/overview-insights")
@role_required("ADMIN", "MANAGER", "ACCOUNTANT", "HR")
def overview_insights():
    """Return current fatigue, fuel/battery watchlist, and active fleet alerts."""
    from ..models.trip import Trip

    now = dt.datetime.now(dt.timezone.utc)
    threshold = 25
    urgent_fuel_threshold = 10
    stale_after = dt.timedelta(minutes=15)
    severity_order = {"urgent": 0, "warning": 1, "info": 2}
    fatigue = get_fatigue_summary()
    vehicles = list(Vehicle.objects.order_by("vehicle_model"))
    telemetry_by_vehicle = {
        item.vehicle_id: item
        for item in VehicleTelemetry.objects(vehicle_id__in=[str(v.vehicle_id) for v in vehicles])
    }
    fuel_watchlist = []
    reported_vehicle_count = 0
    unreported_vehicle_count = 0
    alerts = []

    def add_alert(alert_id, alert_type, severity, title, detail, created_at):
        alerts.append({
            "id": str(alert_id),
            "type": alert_type,
            "severity": severity,
            "title": title,
            "detail": detail,
            "created_at": created_at.isoformat() if created_at else None,
        })

    def vehicle_label(vehicle):
        return vehicle.registration_id or vehicle.vehicle_model

    active_vehicle_ids = {
        str(trip.vehicle_id)
        for trip in Trip.objects(status="ONGOING", started_at__ne=None).only("vehicle_id")
    }
    for vehicle in vehicles:
        vehicle_id = str(vehicle.vehicle_id)
        telemetry = telemetry_by_vehicle.get(vehicle_id)
        level = telemetry.energy_percentage if telemetry else None
        if level is None:
            unreported_vehicle_count += 1
        else:
            reported_vehicle_count += 1
            if level <= threshold:
                energy_type = "battery" if vehicle.fuel_type == "EV" else "fuel"
                fuel_watchlist.append({
                    "vehicle_id": vehicle_id,
                    "vehicle_model": vehicle.vehicle_model,
                    "registration_id": vehicle.registration_id,
                    "fuel_type": vehicle.fuel_type,
                    "energy_type": energy_type,
                    "percentage": level,
                    "status": vehicle.status,
                    "updated_at": telemetry.updated_at.isoformat() if telemetry.updated_at else None,
                })
                severity = "urgent" if level <= urgent_fuel_threshold else "warning"
                add_alert(
                    f"energy-{vehicle_id}", "LOW_ENERGY", severity,
                    f"Low {energy_type} level",
                    f"{vehicle_label(vehicle)} is at {level:g}%.",
                    telemetry.updated_at,
                )

        if telemetry and telemetry.sos_active:
            reason = (telemetry.sos_reason or "Fleet support requested").replace("_", " ").title()
            add_alert(
                f"sos-{vehicle_id}", "SOS", "urgent", "Active vehicle SOS",
                f"{vehicle_label(vehicle)} · {reason}.",
                telemetry.sos_triggered_at or telemetry.updated_at,
            )

        if vehicle_id in active_vehicle_ids:
            if telemetry is None:
                add_alert(
                    f"telemetry-missing-{vehicle_id}", "TELEMETRY", "warning",
                    "Telemetry unavailable",
                    f"No location telemetry has been received for active vehicle {vehicle_label(vehicle)}.",
                    vehicle.updated_at,
                )
            elif telemetry.updated_at:
                updated_at = _utc(telemetry.updated_at)
                if now - updated_at > stale_after:
                    add_alert(
                        f"telemetry-stale-{vehicle_id}", "TELEMETRY", "warning",
                        "Vehicle telemetry is stale",
                        f"{vehicle_label(vehicle)} last reported {round((now - updated_at).total_seconds() / 60)} minutes ago.",
                        telemetry.updated_at,
                    )

    for driver_summary in fatigue["drivers"]:
        if not driver_summary["data_reported"] or not driver_summary["shift_active"]:
            continue
        level = driver_summary["fatigue_level"]
        if level not in {"MEDIUM", "HIGH"}:
            continue
        continuous_minutes = driver_summary["continuous_driving_minutes"]
        duration = f"{continuous_minutes:g} minutes of continuous driving"
        add_alert(
            f"fatigue-{driver_summary['driver_id']}", "DRIVER_FATIGUE",
            "urgent" if level == "HIGH" else "warning",
            "High driver fatigue estimate" if level == "HIGH" else "Driver break recommended",
            f"{driver_summary['driver_name']} · {duration} · score {driver_summary['fatigue_score']}/100.",
            dt.datetime.fromisoformat(driver_summary["updated_at"]) if driver_summary["updated_at"] else now,
        )

    for dispatch in DispatchRequest.objects(status="BLOCKED").only(
        "request_id", "priority", "reason", "created_at", "updated_at"
    ):
        urgent = str(dispatch.priority or "").upper() == "URGENT"
        add_alert(
            f"dispatch-{dispatch.request_id}", "BLOCKED_DISPATCH",
            "urgent" if urgent else "warning", "Dispatch request is blocked",
            f"Request {dispatch.request_id} · {dispatch.reason or 'No available assignment'}.",
            dispatch.updated_at or dispatch.created_at,
        )

    for record in Maintenance.objects(status="IN_PROGRESS").only(
        "maintenance_id", "vehicle_id", "maintenance_type", "created_at", "updated_at"
    ):
        vehicle = next((item for item in vehicles if str(item.vehicle_id) == str(record.vehicle_id)), None)
        vehicle_name = vehicle_label(vehicle) if vehicle else str(record.vehicle_id)
        add_alert(
            f"maintenance-{record.maintenance_id}", "MAINTENANCE", "info",
            "Vehicle maintenance in progress",
            f"{vehicle_name} · {record.maintenance_type.replace('_', ' ').title()}.",
            record.updated_at or record.created_at,
        )

    # Keep severity first, then show the newest items within that severity.
    alerts.sort(key=lambda item: item["created_at"] or "", reverse=True)
    alerts.sort(key=lambda item: severity_order.get(item["severity"], 3))
    alert_total = len(alerts)
    urgent_alert_total = sum(1 for item in alerts if item["severity"] == "urgent")
    alerts = alerts[:50]

    return jsonify({
        "fatigue": fatigue,
        "fuel_watchlist": {
            "threshold_percentage": threshold,
            "reported_vehicle_count": reported_vehicle_count,
            "unreported_vehicle_count": unreported_vehicle_count,
            "below_threshold_count": len(fuel_watchlist),
            "vehicles": fuel_watchlist,
        },
        "alerts": alerts,
        "alert_summary": {
            "total": alert_total,
            "urgent": urgent_alert_total,
        },
        "generated_at": now.isoformat(),
    }), 200
