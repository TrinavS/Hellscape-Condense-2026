import type { BackendDriver, BackendTrip, BackendVehicle } from "../fleetApi";
import type { Driver, Trip, Vehicle } from "./types";

export function mapVehicleStatus(status: string): Vehicle["status"] {
  if (status === "ON_DELIVERY" || status === "ON_TRIP") return "On trip";
  if (status === "MAINTENANCE") return "Maintenance";
  return "Available";
}

export function mapFuelType(fuel: string): Vehicle["fuel"] {
  return ({ DIESEL: "Diesel", PETROL: "Petrol", CNG: "CNG", EV: "EV" } as Record<string, Vehicle["fuel"]>)[fuel.toUpperCase()] ?? "Diesel";
}

export function toVehicle(vehicle: BackendVehicle): Vehicle {
  return {
    id: vehicle.vehicle_id,
    name: vehicle.vehicle_model,
    model: vehicle.vehicle_model,
    plate: vehicle.registration_id || "—",
    status: mapVehicleStatus(vehicle.status),
    fuel: mapFuelType(vehicle.fuel_type),
    requiredLicenseType: vehicle.required_license_type,
    level: vehicle.telemetry?.energy_percentage ?? null,
    capacity: `${new Intl.NumberFormat("en-IN").format(vehicle.max_capacity)} kg`,
    driver: "—",
    route: "—",
    backendManaged: true,
  };
}

export function toDriver(driver: BackendDriver): Driver {
  const name = driver.name.trim();
  const initials = name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase();
  const status = ({ AVAILABLE: "Available", ON_TRIP: "On trip", ON_LEAVE: "On leave", SUSPENDED: "Suspended" } as Record<string, Driver["status"]>)[driver.status.toUpperCase()] ?? "Available";
  return {
    id: driver.driver_id,
    name,
    initials,
    contact: driver.contact,
    licence: `${driver.license_type} · ${driver.license}`,
    experience: driver.experience_years,
    status,
    fatigue: "Not reported",
    backendManaged: true,
  };
}

export function toTrip(trip: BackendTrip, vehicles: Vehicle[], drivers: Driver[]): Trip {
  const vehicle = vehicles.find(item => item.id === trip.vehicle_id);
  const driver = drivers.find(item => item.id === trip.driver_id);
  const status = ({ DRAFT: "Scheduled", ONGOING: "In progress", COMPLETED: "Completed" } as Record<string, Trip["status"]>)[trip.status.toUpperCase()] ?? "Scheduled";
  const point = (value: { lat: number; lon: number; label?: string }) => value.label || `${value.lat.toFixed(4)}, ${value.lon.toFixed(4)}`;
  return {
    id: trip.trip_id,
    vehicle: vehicle?.name ?? trip.vehicle_id,
    route: `${point(trip.pickup)} → ${point(trip.drop)}`,
    driver: driver?.name ?? "Unassigned",
    status,
    eta: trip.eta_at ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(trip.eta_at)) : "To be confirmed",
    distance: `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(trip.route_total_km)} km`,
    fuel: vehicle?.level == null ? "—" : `${vehicle.level}%`,
    serviceDate: trip.created_at?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
  };
}

export function statusTone(status: string) {
  return ({ Available: "green", "On trip": "blue", "In progress": "blue", Scheduled: "amber", Completed: "neutral", Maintenance: "amber", "On leave": "neutral", Suspended: "red", Low: "green", Medium: "amber", High: "red", ADMIN: "navy", MANAGER: "blue", HR: "teal", ACCOUNTANT: "neutral" } as Record<string, string>)[status] ?? "neutral";
}
