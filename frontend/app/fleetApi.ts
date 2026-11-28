export type BackendVehicle = {
  vehicle_id: string;
  vehicle_model: string;
  max_capacity: number;
  status: string;
  fuel_type: string;
  location?: { type?: string; coordinates?: [number, number] } | null;
};

export type BackendDriver = {
  driver_id: string;
  name: string;
  contact: string;
  license: string;
  license_type: string;
  experience_years: number;
  status: string;
};

export type BackendTrip = {
  trip_id: string;
  vehicle_id: string;
  driver_id?: string | null;
  status: string;
  weight: number;
  pickup: { lat: number; lon: number };
  drop: { lat: number; lon: number };
  route_total_km: number;
  created_at?: string | null;
};

export type AssignmentResponse = {
  status: "success";
  reserved: boolean;
  trip_ids: string[];
  assignments: { request_id: string; vehicle_id: string }[];
  routes: { vehicle_id: string; total_km: number }[];
};

export type FleetPerformanceMetric = "utilisation" | "trips";
export type FleetPerformance = {
  metric: FleetPerformanceMetric;
  period: 7 | 30;
  average: number;
  change_percent: number | null;
  data: { date: string; value: number }[];
  healthy_range?: { min: number; max: number };
};

export async function backendRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/backend/${path.replace(/^\/+/, "")}`, {
      ...init,
      cache: "no-store",
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new Error("Could not reach the Flask backend. Check that it is running on port 6050.");
  }

  const payload = await response.json().catch(() => ({})) as { status?: string; message?: string };
  if (!response.ok || (payload.status && payload.status !== "success")) {
    throw new Error(payload.message || payload.status || `Backend request failed (${response.status}).`);
  }
  return payload as T;
}

export async function getVehicles() {
  const response = await backendRequest<{ vehicles: Record<string, BackendVehicle> }>("api/vehicle/?limit=100");
  return Object.values(response.vehicles ?? {});
}

export async function getDrivers() {
  const response = await backendRequest<{ drivers: Record<string, BackendDriver> }>("api/drivers/?limit=100");
  return Object.values(response.drivers ?? {});
}

export async function getTrips() {
  const response = await backendRequest<{ trips: BackendTrip[] }>("api/trip/?limit=100");
  return response.trips ?? [];
}

export function getEngineStatus() {
  return backendRequest<{ status: "success"; engine: string }>("api/trip/engine");
}

export function getFleetPerformance(metric: FleetPerformanceMetric, period: 7 | 30) {
  return backendRequest<FleetPerformance>(`api/dashboard/fleet-performance?metric=${metric}&period=${period}`);
}
