export type BackendVehicle = {
  vehicle_id: string;
  vehicle_model: string;
  registration_id?: string | null;
  max_capacity: number;
  status: string;
  fuel_type: string;
  required_license_type: string;
  location?: { lat: number; lon: number } | null;
  telemetry?: { moving: boolean | null; speed_kph: number | null; energy_percentage: number | null; vehicle_status: string | null; updated_at: string | null } | null;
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
  pickup: { lat: number; lon: number; label?: string };
  drop: { lat: number; lon: number; label?: string };
  stops?: { sequence: number; type: "PICKUP" | "DROPOFF"; lat: number; lon: number; cumulative_km: number; label?: string }[];
  route_total_km: number;
  geometry?: [number, number][];
  route_duration_s?: number | null;
  eta_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  route_source?: string | null;
  created_at?: string | null;
};

export type DispatchRequest = {
  request_id: string; weight: number; pickup: { lat: number; lon: number }; drop: { lat: number; lon: number };
  priority: string; status: "RECEIVED" | "PLANNED" | "ASSIGNED" | "ACTIVE" | "COMPLETED" | "BLOCKED";
  reason?: string | null; trip_id?: string | null; vehicle_id?: string | null; driver_id?: string | null; created_at?: string | null;
};

export type MaintenanceRecord = {
  maintenance_id: string; vehicle_id: string; maintenance_type: string; description: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"; scheduled_date: string | null;
  vehicle?: BackendVehicle | null;
};

export type BackendFuelLog = {
  log_id: string;
  vehicle_id: string;
  fuel_type: string;
  quantity: number;
  unit: string;
  amount_paid: number;
  price_per_unit: number;
  odometer_km: number | null;
  filled_at: string;
};

export type AssignmentResponse = {
  status: "success";
  reserved: boolean;
  trip_ids: string[];
  assignments: { request_id: string; vehicle_id: string; driver_id: string }[];
  routes: {
    vehicle_id: string;
    driver_id: string;
    total_km: number;
    stops: { request_id: string; type: "PICKUP" | "DROPOFF"; lat: number; lon: number; cumulative_km: number; label?: string }[];
    geometry?: [number, number][];
    distance_m?: number;
    duration_s?: number;
    source?: string;
    labels?: Record<string, string>;
  }[];
  unassigned: { request_id: string; reason: string }[];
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

export type FatigueDriverSummary = {
  driver_id: string;
  driver_name: string;
  driver_status: string;
  data_reported: boolean;
  fatigue_score: number | null;
  fatigue_level: "LOW" | "MEDIUM" | "HIGH" | "NOT_REPORTED";
  shift_active: boolean;
  shift_started_at: string | null;
  shift_ended_at: string | null;
  continuous_driving_minutes: number | null;
  total_driving_minutes: number | null;
  break_count: number | null;
  completed_break_count: number | null;
  restorative_break_count?: number | null;
  total_break_minutes: number | null;
  last_break_ended_at: string | null;
  is_driving: boolean;
  trip_active: boolean;
  on_break: boolean;
  break_started_at: string | null;
  updated_at: string | null;
};

export type FleetAlert = {
  id: string;
  type: string;
  severity: "urgent" | "warning" | "info";
  title: string;
  detail: string;
  created_at: string | null;
};

export type OverviewInsights = {
  fatigue: {
    drivers: FatigueDriverSummary[];
    summary: {
      driver_count: number;
      tracked_count: number;
      active_count: number;
      not_reported_count: number;
      high_count: number;
      medium_count: number;
      low_count: number;
    };
  };
  fuel_watchlist: {
    threshold_percentage: number;
    reported_vehicle_count: number;
    unreported_vehicle_count: number;
    below_threshold_count: number;
    vehicles: {
      vehicle_id: string;
      vehicle_model: string;
      registration_id: string | null;
      fuel_type: string;
      energy_type: "fuel" | "battery";
      percentage: number;
      status: string;
      updated_at: string | null;
    }[];
  };
  alerts: FleetAlert[];
  alert_summary: { total: number; urgent: number };
  generated_at: string;
};

export type UserRole = "ADMIN" | "MANAGER" | "ACCOUNTANT" | "HR";
export type AuthUser = {
  user_id: string;
  username: string;
  email: string;
  role: UserRole;
};
export type AuthSession = {
  accessToken: string;
  user: AuthUser;
};

const AUTH_SESSION_KEY = "wayfinder-auth-session-v1";
const USER_ROLES: UserRole[] = ["ADMIN", "MANAGER", "ACCOUNTANT", "HR"];

function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && USER_ROLES.includes(value as UserRole);
}

export function getAuthSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.sessionStorage.getItem(AUTH_SESSION_KEY) ?? "null") as AuthSession | null;
    if (!value?.accessToken || !value.user?.user_id || !isUserRole(value.user.role)) return null;
    return value;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession) {
  window.sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
}

export function clearAuthSession() {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(AUTH_SESSION_KEY);
}

export async function backendRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const session = getAuthSession();
  if (session?.accessToken) headers.set("Authorization", `Bearer ${session.accessToken}`);
  try {
    response = await fetch(`/api/backend/${path.replace(/^\/+/, "")}`, {
      ...init,
      cache: "no-store",
      headers,
    });
  } catch {
    throw new Error("Could not reach the Flask backend. Check that it is running on port 6050.");
  }

  const payload = await response.json().catch(() => ({})) as { status?: string; message?: string; unassigned?: { request_id?: string; reason?: string }[] };
  if (response.status === 401 && session?.accessToken) {
    clearAuthSession();
    window.dispatchEvent(new CustomEvent("wayfinder:auth-expired"));
  }
  if (!response.ok || (payload.status && payload.status !== "success")) {
    const reasons = payload.unassigned?.map(item => item.reason).filter((reason): reason is string => Boolean(reason));
    const detail = reasons?.length ? ` (${[...new Set(reasons)].join(", ")})` : "";
    const method = (init.method || "GET").toUpperCase();
    throw new Error(`${payload.message || payload.status || `${method} ${path} failed (${response.status}).`}${detail}`);
  }
  return payload as T;
}

export async function signIn(username: string, password: string): Promise<AuthSession> {
  const result = await backendRequest<{ access_token: string; user: AuthUser }>("api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  if (!result.access_token || !result.user || !isUserRole(result.user.role)) throw new Error("The backend did not return a valid login session.");
  const session = { accessToken: result.access_token, user: result.user };
  saveAuthSession(session);
  return session;
}

export async function createStaffAccount(input: { username: string; email: string; password: string; role: Exclude<UserRole, "ADMIN"> }) {
  return backendRequest<{ message: string; user: AuthUser }>("api/auth/create-staff", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getStaffAccounts() {
  const response = await backendRequest<{ users: AuthUser[] }>("api/auth/users");
  return response.users ?? [];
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
  const response = await backendRequest<{ trips: BackendTrip[] }>("api/trip/?limit=200");
  return response.trips ?? [];
}

export async function getDispatchRequests() {
  const response = await backendRequest<{ requests: DispatchRequest[] }>("api/trip/requests?limit=200");
  return response.requests ?? [];
}

export async function retryDispatchRequest(requestId: string) {
  return backendRequest<{ status: "success" }>(`api/trip/requests/${encodeURIComponent(requestId)}/retry`, { method: "POST" });
}

export async function updateTripLifecycle(tripId: string, action: "start" | "complete") {
  return backendRequest<{ status: "success" }>(`api/trip/${encodeURIComponent(tripId)}/${action}`, { method: "POST" });
}

export async function getMaintenanceRecords() {
  const response = await backendRequest<{ maintenance_records: Record<string, MaintenanceRecord> }>("api/maintainance/?limit=100");
  return Object.values(response.maintenance_records ?? {});
}

export async function addMaintenanceRecord(input: { vehicle_id: string; maintenance_type: string; description: string; scheduled_date: string }) {
  return backendRequest<{ status: "success"; maintenance_id: string }>("api/maintainance/add", { method: "POST", body: JSON.stringify(input) });
}

export async function updateMaintenanceStatus(id: string, status: MaintenanceRecord["status"]) {
  return backendRequest<{ status: "success" }>(`api/maintainance/${encodeURIComponent(id)}/status`, { method: "POST", body: JSON.stringify({ status }) });
}

export async function deleteVehicle(vehicleId: string) {
  return backendRequest<{ status: "success"; message: string }>(`api/vehicle/${encodeURIComponent(vehicleId)}`, { method: "DELETE" });
}

export async function deleteDriver(driverId: string) {
  return backendRequest<{ status: "success"; message: string }>(`api/drivers/${encodeURIComponent(driverId)}`, { method: "DELETE" });
}

export async function getFuelLogs(period: 7 | 30 | 90 | 365 = 365) {
  return backendRequest<{ count: number; total_quantity: number; total_spent: number; records: BackendFuelLog[] }>(`api/costing/fuel-logs?period=${period}`);
}

export async function addFuelLog(input: { vehicle_id: string; quantity: number; amount_paid: number; odometer_km: number }) {
  return backendRequest<{ status: "success"; message: string; record: BackendFuelLog }>("api/costing/fuel-logs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deleteFuelLog(logId: string) {
  return backendRequest<{ status: "success"; message: string }>(`api/costing/fuel-logs/${encodeURIComponent(logId)}`, { method: "DELETE" });
}

export function getEngineStatus() {
  return backendRequest<{ status: "success"; engine: string }>("api/trip/engine");
}

export function getFleetPerformance(metric: FleetPerformanceMetric, period: 7 | 30) {
  return backendRequest<FleetPerformance>(`api/dashboard/fleet-performance?metric=${metric}&period=${period}`);
}

export function getOverviewInsights() {
  return backendRequest<OverviewInsights>("api/dashboard/overview-insights");
}

export function startDriverBreak(driverId: string) {
  return backendRequest<{ status: "success"; driver: FatigueDriverSummary }>(`api/fatigue/${encodeURIComponent(driverId)}/break/start`, { method: "POST" });
}

export function endDriverBreak(driverId: string) {
  return backendRequest<{ status: "success"; driver: FatigueDriverSummary }>(`api/fatigue/${encodeURIComponent(driverId)}/break/end`, { method: "POST" });
}

export function endDriverShift(driverId: string) {
  return backendRequest<{ status: "success"; driver: FatigueDriverSummary }>(`api/fatigue/${encodeURIComponent(driverId)}/shift/end`, { method: "POST" });
}
