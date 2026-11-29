"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type UIEvent } from "react";
import CostingPanel from "./costing/CostingPanel";
import { downloadCsv } from "./csv";
import { addMaintenanceRecord, backendRequest, clearAuthSession, createStaffAccount, deleteDriver, deleteVehicle, getAuthSession, getDispatchRequests, getDrivers, getEngineStatus, getFleetPerformance, getMaintenanceRecords, getTrips, getVehicles, retryDispatchRequest, signIn, updateMaintenanceStatus, updateTripLifecycle, type AssignmentResponse, type AuthSession, type AuthUser, type BackendDriver, type BackendTrip, type BackendVehicle, type DispatchRequest, type FleetPerformance, type MaintenanceRecord, type UserRole } from "./fleetApi";

type Section = "Overview" | "Live map" | "Vehicles" | "Drivers" | "Trips" | "Maintenance" | "Costing" | "RBAC";
type InsightKind = "utilisation" | "fatigue" | "fuel" | "alerts";
type Vehicle = { id: string; name: string; model: string; plate: string; status: "Available" | "On trip" | "Maintenance"; fuel: "Diesel" | "Petrol" | "CNG" | "EV"; requiredLicenseType?: string; level: number | null; capacity: string; driver: string; route: string; backendManaged?: boolean };
type Driver = { id: string; name: string; initials: string; contact: string; licence: string; experience: number; status: "Available" | "On trip" | "On leave" | "Suspended"; fatigue: "Low" | "Medium" | "High" | "Not reported"; backendManaged?: boolean };
type Trip = { id: string; vehicle: string; route: string; driver: string; status: "In progress" | "Scheduled" | "Completed"; eta: string; distance: string; fuel: string; serviceDate: string };

const simulationBaseUrl = (process.env.NEXT_PUBLIC_SIMULATION_URL || "http://127.0.0.1:6060").replace(/\/+$/, "");

const initialVehicles: Vehicle[] = [
  { id: "VH-2048", name: "Bluebird Express", model: "Tata Prima 5530.S", plate: "KA 03 MN 4821", status: "On trip", fuel: "Diesel", level: 68, capacity: "28,000 kg", driver: "Arjun Mehta", route: "Bengaluru → Chennai" },
  { id: "VH-2046", name: "Coastal Runner", model: "Ashok Leyland 1920", plate: "KA 05 PQ 7204", status: "Available", fuel: "Diesel", level: 91, capacity: "16,000 kg", driver: "—", route: "—" },
  { id: "VH-2041", name: "Green Mile", model: "Tata Ultra T.7 EV", plate: "KA 51 AC 1120", status: "On trip", fuel: "EV", level: 42, capacity: "7,500 kg", driver: "Priya Nair", route: "Mysuru → Bengaluru" },
  { id: "VH-2038", name: "Northstar", model: "Eicher Pro 6048", plate: "TN 09 JK 2486", status: "Maintenance", fuel: "Diesel", level: 16, capacity: "35,000 kg", driver: "—", route: "—" },
  { id: "VH-2035", name: "City Hopper", model: "Tata Ace Gold CNG", plate: "KA 01 AB 8316", status: "Available", fuel: "CNG", level: 74, capacity: "750 kg", driver: "—", route: "—" },
  { id: "VH-2029", name: "Sunrise Haul", model: "BharatBenz 3528C", plate: "AP 39 BR 2029", status: "On trip", fuel: "Diesel", level: 23, capacity: "32,000 kg", driver: "Karan Singh", route: "Hyderabad → Vijayawada" },
];
const initialDrivers: Driver[] = [
  { id: "DR-1024", name: "Arjun Mehta", initials: "AM", contact: "+91 98765 43210", licence: "HMV · KA-0420190012", experience: 8, status: "On trip", fatigue: "Low" },
  { id: "DR-1021", name: "Priya Nair", initials: "PN", contact: "+91 98450 12345", licence: "HMV · KA-0520210008", experience: 5, status: "On trip", fatigue: "Medium" },
  { id: "DR-1018", name: "Karan Singh", initials: "KS", contact: "+91 99887 65432", licence: "HMV · AP-0320170024", experience: 10, status: "On trip", fatigue: "Low" },
  { id: "DR-1016", name: "Meera Iyer", initials: "MI", contact: "+91 98440 72918", licence: "HMV · KA-0820220015", experience: 4, status: "Available", fatigue: "Low" },
  { id: "DR-1012", name: "Rohan Das", initials: "RD", contact: "+91 99001 16234", licence: "HMV · TN-1120180031", experience: 7, status: "Available", fatigue: "High" },
  { id: "DR-1007", name: "Divya Rao", initials: "DR", contact: "+91 98451 60789", licence: "HMV · KA-0720200028", experience: 6, status: "On leave", fatigue: "Low" },
];
const initialTrips: Trip[] = [
  { id: "TR-0832", vehicle: "Bluebird Express", route: "Bengaluru → Chennai", driver: "Arjun Mehta", status: "In progress", eta: "Today, 2:40 PM", distance: "347 km", fuel: "68%", serviceDate: "2026-11-28" },
  { id: "TR-0829", vehicle: "Green Mile", route: "Mysuru → Bengaluru", driver: "Priya Nair", status: "In progress", eta: "Today, 12:15 PM", distance: "143 km", fuel: "42%", serviceDate: "2026-11-28" },
  { id: "TR-0826", vehicle: "Sunrise Haul", route: "Hyderabad → Vijayawada", driver: "Karan Singh", status: "In progress", eta: "Today, 4:10 PM", distance: "274 km", fuel: "23%", serviceDate: "2026-11-28" },
  { id: "TR-0822", vehicle: "Coastal Runner", route: "Bengaluru → Mangaluru", driver: "Meera Iyer", status: "Scheduled", eta: "Today, 1:30 PM", distance: "351 km", fuel: "91%", serviceDate: "2026-11-28" },
  { id: "TR-0816", vehicle: "City Hopper", route: "Bengaluru city loop", driver: "Rohan Das", status: "Completed", eta: "Yesterday, 5:20 PM", distance: "62 km", fuel: "74%", serviceDate: "2026-11-27" },
];

function mapVehicleStatus(status: string): Vehicle["status"] {
  if (status === "ON_DELIVERY" || status === "ON_TRIP") return "On trip";
  if (status === "MAINTENANCE") return "Maintenance";
  return "Available";
}

function mapFuelType(fuel: string): Vehicle["fuel"] {
  return ({ DIESEL: "Diesel", PETROL: "Petrol", CNG: "CNG", EV: "EV" } as Record<string, Vehicle["fuel"]>)[fuel.toUpperCase()] ?? "Diesel";
}

function toVehicle(vehicle: BackendVehicle): Vehicle {
  return {
    id: vehicle.vehicle_id,
    name: vehicle.vehicle_model,
    model: vehicle.vehicle_model,
    plate: "—",
    status: mapVehicleStatus(vehicle.status),
    fuel: mapFuelType(vehicle.fuel_type),
    requiredLicenseType: vehicle.required_license_type,
    level: null,
    capacity: `${new Intl.NumberFormat("en-IN").format(vehicle.max_capacity)} kg`,
    driver: "—",
    route: "—",
    backendManaged: true,
  };
}

function toDriver(driver: BackendDriver): Driver {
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

function toTrip(trip: BackendTrip, vehicles: Vehicle[], drivers: Driver[]): Trip {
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
const nav: { label: Section; icon: string; group?: string }[] = [
  { label: "Overview", icon: "grid", group: "WORKSPACE" }, { label: "Live map", icon: "map" }, { label: "Vehicles", icon: "truck" }, { label: "Drivers", icon: "users" }, { label: "Trips", icon: "route" }, { label: "Maintenance", icon: "wrench" }, { label: "Costing", icon: "calculator" }, { label: "RBAC", icon: "shield", group: "MANAGEMENT" },
];
const roleSections: Record<UserRole, Section[]> = {
  ADMIN: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Maintenance", "Costing", "RBAC"],
  MANAGER: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Maintenance", "Costing"],
  ACCOUNTANT: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Costing"],
  HR: ["Overview", "Live map", "Vehicles", "Drivers", "Trips", "Maintenance", "Costing"],
};
const roleDescriptions: Record<UserRole, string> = {
  ADMIN: "Full workspace access, including creating staff accounts.",
  MANAGER: "Read and write access to vehicles, drivers, trips and costing.",
  ACCOUNTANT: "Read access to fleet data, with read and write access to costing.",
  HR: "Read and write access to driver records, with read access across the fleet.",
};

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15m6-12v15"/></>,
    truck: <><path d="M3 6h11v12H3zM14 10h4l3 3v5h-7"/><circle cx="7.5" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    route: <><circle cx="6" cy="19" r="3"/><path d="M9 19h2a4 4 0 0 0 4-4V9a4 4 0 0 1 4-4h1"/><circle cx="18" cy="5" r="3"/></>,
    wrench: <><path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4L14 13l-3-3z"/></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11"/><path d="m9 12 2 2 4-4"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
    moon: <path d="M20.8 14.2A8.5 8.5 0 0 1 9.8 3.2 8.5 8.5 0 1 0 20.8 14.2Z"/>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    down: <path d="m7 10 5 5 5-5"/>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    fuel: <><path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17M3 12h12M7 7h4m8-1 2 2v9a2 2 0 0 1-4 0v-5h2"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    filter: <><path d="M4 7h16M7 12h10m-7 5h4"/></>,
    calculator: <><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8v4H8zM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/></>,
  };
  return <svg {...common}>{paths[name] ?? paths.grid}</svg>;
}

function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) { return <span className={`badge badge-${tone}`}><i />{children}</span>; }
function Avatar({ initials, tint = "blue" }: { initials: string; tint?: string }) { return <span className={`avatar avatar-${tint}`}>{initials}</span>; }
function StatusTone(status: string) { return ({ Available: "green", "On trip": "blue", "In progress": "blue", Scheduled: "amber", Completed: "neutral", Maintenance: "amber", "On leave": "neutral", Suspended: "red", Low: "green", Medium: "amber", High: "red", ADMIN: "navy", MANAGER: "blue", HR: "teal", ACCOUNTANT: "neutral" } as Record<string, string>)[status] ?? "neutral"; }

export default function Home() {
  const [section, setSection] = useState<Section>("Overview");
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [drivers, setDrivers] = useState(initialDrivers);
  const [trips, setTrips] = useState(initialTrips);
  const [backendVehicles, setBackendVehicles] = useState<BackendVehicle[]>([]);
  const [backendDrivers, setBackendDrivers] = useState<BackendDriver[]>([]);
  const [backendTrips, setBackendTrips] = useState<BackendTrip[]>([]);
  const [dispatchRequests, setDispatchRequests] = useState<DispatchRequest[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const [dark, setDark] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [modal, setModal] = useState<Section | null>(null);
  const [toast, setToast] = useState("");
  const [sort, setSort] = useState(true);
  const [insight, setInsight] = useState<InsightKind | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [backendStatus, setBackendStatus] = useState<"connecting" | "connected" | "partial" | "offline">("connecting");
  const [engineReady, setEngineReady] = useState<boolean | null>(null);
  const [overviewPerformance, setOverviewPerformance] = useState<FleetPerformance | null>(null);
  const [navbarVisible, setNavbarVisible] = useState(true);
  const simulationFrameRef = useRef<HTMLIFrameElement>(null);
  const contentPaneRef = useRef<HTMLDivElement>(null);
  const floatingNavRef = useRef<HTMLElement>(null);
  const previousScrollTop = useRef(0);
  const role = authSession?.user.role ?? null;
  const allowedSections = role ? roleSections[role] : [];
  const visibleNav = nav.filter(item => allowedSections.includes(item.label));
  const canManageVehicles = role === "ADMIN" || role === "MANAGER";
  const canManageDrivers = role === "ADMIN" || role === "MANAGER" || role === "HR";
  const canManageTrips = role === "ADMIN" || role === "MANAGER";
  const canEditCosting = role === "ADMIN" || role === "MANAGER" || role === "ACCOUNTANT";
  const userName = authSession?.user.username ?? "";
  const userInitials = userName.split(/[\s._-]+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "U";
  useEffect(() => {
    const saved = window.localStorage.getItem("wayfinder-theme-v2");
    setDark(saved ? saved === "dark" : true);
    setThemeReady(true);
  }, []);
  useEffect(() => {
    setAuthSession(getAuthSession());
    setAuthReady(true);
    const onAuthExpired = () => {
      setAuthSession(null);
      setSection("Overview");
      setBackendStatus("offline");
      setBackendVehicles([]);
      setBackendDrivers([]);
      setBackendTrips([]);
      setDispatchRequests([]);
      setLoginError("Your session expired. Sign in again.");
    };
    window.addEventListener("wayfinder:auth-expired", onAuthExpired);
    return () => window.removeEventListener("wayfinder:auth-expired", onAuthExpired);
  }, []);
  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.classList.toggle("dark", dark);
    window.localStorage.setItem("wayfinder-theme-v2", dark ? "dark" : "light");
  }, [dark, themeReady]);
  useEffect(() => {
    const navElement = floatingNavRef.current;
    const activeLink = navElement?.querySelector<HTMLButtonElement>(".floating-nav-link.active");
    if (!navElement || !activeLink) return;
    const linkLeft = activeLink.getBoundingClientRect().left - navElement.getBoundingClientRect().left + navElement.scrollLeft;
    const linkRight = linkLeft + activeLink.offsetWidth;
    if (linkLeft < navElement.scrollLeft || linkRight > navElement.scrollLeft + navElement.clientWidth) {
      navElement.scrollTo({ left: Math.max(0, linkLeft - 12), behavior: "smooth" });
    }
  }, [section]);
  useEffect(() => {
    if (!authReady || !authSession) return;
    let active = true;
    setBackendStatus("connecting");
    void Promise.allSettled([getVehicles(), getDrivers(), getTrips(), getEngineStatus(), getFleetPerformance("utilisation", 7), getDispatchRequests()] as const).then(([vehicleResult, driverResult, tripResult, engineResult, performanceResult, dispatchResult]) => {
      if (!active) return;
      const loadedVehicles = vehicleResult.status === "fulfilled" ? vehicleResult.value.map(toVehicle) : initialVehicles;
      const loadedDrivers = driverResult.status === "fulfilled" ? driverResult.value.map(toDriver) : initialDrivers;
      if (vehicleResult.status === "fulfilled") {
        setVehicles(loadedVehicles);
        setBackendVehicles(vehicleResult.value);
      } else setBackendVehicles([]);
      if (driverResult.status === "fulfilled") {
        setDrivers(loadedDrivers);
        setBackendDrivers(driverResult.value);
      } else setBackendDrivers([]);
      if (tripResult.status === "fulfilled") {
        setTrips(tripResult.value.map(trip => toTrip(trip, loadedVehicles, loadedDrivers)));
        setBackendTrips(tripResult.value);
      } else setBackendTrips([]);
      if (dispatchResult.status === "fulfilled") setDispatchRequests(dispatchResult.value);
      const availableResources = [vehicleResult, driverResult, tripResult].filter(result => result.status === "fulfilled").length;
      setBackendStatus(availableResources === 3 ? "connected" : availableResources === 0 ? "offline" : "partial");
      setEngineReady(engineResult.status === "fulfilled");
      if (performanceResult.status === "fulfilled") setOverviewPerformance(performanceResult.value);
    });
    return () => { active = false; };
  }, [authReady, authSession?.accessToken]);
  const sendBackendFleetToSimulation = useCallback(() => {
    if (!authSession) return;
    try {
      simulationFrameRef.current?.contentWindow?.postMessage({
        type: "WAYFINDER_BACKEND_FLEET",
        payload: {
          vehicles: backendVehicles.map(({ vehicle_id, vehicle_model, status, location, telemetry }) => ({ vehicle_id, vehicle_model, status, location, telemetry })),
          drivers: backendDrivers.map(({ driver_id, name }) => ({ driver_id, name })),
          trips: backendTrips.map(({ trip_id, vehicle_id, driver_id, status, weight, pickup, drop, stops, route_total_km, geometry, route_duration_s, eta_at, route_source }) => ({
            trip_id, vehicle_id, driver_id, status, weight, pickup, drop, stops, route_total_km, geometry, route_duration_s, eta_at, route_source,
          })),
        },
      }, new URL(simulationBaseUrl).origin);
    } catch {
      // An invalid or unavailable simulation URL leaves the map frame disconnected.
    }
  }, [authSession, backendVehicles, backendDrivers, backendTrips]);
  useEffect(() => {
    if ((section === "Live map" || section === "Overview") && authSession) sendBackendFleetToSimulation();
  }, [section, authSession?.accessToken, sendBackendFleetToSimulation]);
  useEffect(() => {
    if (!["Live map", "Overview", "Trips", "Maintenance"].includes(section) || !authSession) return;
    let active = true;
    const refreshMapData = async () => {
      const [vehicleResult, driverResult, tripResult, dispatchResult] = await Promise.allSettled([getVehicles(), getDrivers(), getTrips(), getDispatchRequests()] as const);
      if (!active) return;
      if (vehicleResult.status === "fulfilled") {
        setBackendVehicles(vehicleResult.value);
        setVehicles(vehicleResult.value.map(toVehicle));
      }
      if (driverResult.status === "fulfilled") {
        setBackendDrivers(driverResult.value);
        setDrivers(driverResult.value.map(toDriver));
      }
      if (tripResult.status === "fulfilled") {
        setBackendTrips(tripResult.value);
        const currentVehicles = vehicleResult.status === "fulfilled" ? vehicleResult.value.map(toVehicle) : [];
        const currentDrivers = driverResult.status === "fulfilled" ? driverResult.value.map(toDriver) : [];
        setTrips(tripResult.value.map(trip => toTrip(trip, currentVehicles, currentDrivers)));
      }
      if (dispatchResult.status === "fulfilled") setDispatchRequests(dispatchResult.value);
    };
    const interval = window.setInterval(() => void refreshMapData(), 5000);
    return () => { active = false; window.clearInterval(interval); };
  }, [section, authSession?.accessToken]);
  useEffect(() => {
    if (!modal) return;
    const activeElement=document.activeElement;
    const previousFocus=activeElement instanceof HTMLElement&&!activeElement.closest(".modal-card")?activeElement:null;
    const card=document.querySelector<HTMLElement>(".modal-backdrop:not(.insight-backdrop) .modal-card");
    card?.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)')?.focus();
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();setModal(null);return;}
      if(event.key==="Tab"){
        const card=document.querySelector<HTMLElement>(".modal-backdrop:not(.insight-backdrop) .modal-card");
        const focusable=card?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])');
        if(!focusable?.length){event.preventDefault();return;}
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    document.addEventListener("keydown",onKeyDown);
    return ()=>{document.removeEventListener("keydown",onKeyDown);if(previousFocus)previousFocus.focus();else document.querySelector<HTMLElement>(".heading-actions .button-primary,.table-toolbar .button-primary")?.focus();};
  },[modal]);
  const filteredVehicles = useMemo(() => vehicles.filter(v => `${v.id} ${v.name} ${v.model} ${v.plate}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || v.status === filter)).sort((a, b) => sort ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)), [vehicles, query, filter, sort]);
  const filteredDrivers = useMemo(() => drivers.filter(d => `${d.id} ${d.name} ${d.licence}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || d.status === filter)), [drivers, query, filter]);
  const filteredTrips = useMemo(() => trips.filter(t => `${t.id} ${t.vehicle} ${t.driver} ${t.route}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || t.status === filter)), [trips, query, filter]);
  const liveDataLoaded = backendStatus === "connected";
  const activeMapRouteCount = new Set(backendTrips.filter(trip => trip.status === "DRAFT" || trip.status === "ONGOING").map(trip => trip.vehicle_id)).size;
  const dashboardVehicleCount = liveDataLoaded ? vehicles.length : 24;
  const dashboardAvailableVehicles = liveDataLoaded ? vehicles.filter(vehicle => vehicle.status === "Available").length : 18;
  const dashboardDriversOnDuty = liveDataLoaded ? drivers.filter(driver => driver.status === "Available" || driver.status === "On trip").length : 18;
  const dashboardDriversOnLeave = liveDataLoaded ? drivers.filter(driver => driver.status === "On leave").length : 4;
  const dashboardActiveTrips = liveDataLoaded ? trips.filter(trip => trip.status !== "Completed").length : 12;
  const dashboardTripsInProgress = liveDataLoaded ? trips.filter(trip => trip.status === "In progress").length : 3;
  const dashboardTripsScheduled = liveDataLoaded ? trips.filter(trip => trip.status === "Scheduled").length : 8;
  const dashboardUtilisation = overviewPerformance?.average ?? (dashboardVehicleCount ? Math.round((liveDataLoaded ? vehicles.filter(vehicle => vehicle.status === "On trip").length : 18) * 100 / dashboardVehicleCount) : 0);
  const dashboardSchedule = liveDataLoaded
    ? trips.filter(trip => trip.status !== "Completed").slice(0, 4).map(trip => ({ time: "—", meridiem: "", title: trip.route, desc: `${trip.vehicle} · ${trip.driver}`, tone: trip.status === "In progress" ? "blue" : "teal", tag: trip.status.toUpperCase() }))
    : [{time:"10:45",meridiem:"AM",title:"Mysuru → Bengaluru",desc:"Green Mile · Priya Nair",tone:"teal",tag:"ARRIVING"},{time:"12:15",meridiem:"PM",title:"Bengaluru → Chennai",desc:"Bluebird Express · Arjun M.",tone:"blue",tag:"IN TRANSIT"},{time:"01:30",meridiem:"PM",title:"Bengaluru → Mangaluru",desc:"Coastal Runner · Meera I.",tone:"amber",tag:"DEPARTING"},{time:"04:10",meridiem:"PM",title:"Hyderabad → Vijayawada",desc:"Sunrise Haul · Karan Singh",tone:"blue",tag:"IN TRANSIT"}];
  function handleContentScroll(event: UIEvent<HTMLDivElement>) {
    const nextScrollTop = event.currentTarget.scrollTop;
    const movement = nextScrollTop - previousScrollTop.current;
    if (nextScrollTop <= 8 || movement < -6) setNavbarVisible(true);
    else if (movement > 6) setNavbarVisible(false);
    previousScrollTop.current = nextScrollTop;
  }
  function notify(message: string) { setToast(message); window.setTimeout(() => setToast(""), 2800); }
  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setLoginBusy(true);
    setLoginError("");
    try {
      const session = await signIn(String(data.get("username") ?? "").trim(), String(data.get("password") ?? ""));
      setAuthSession(session);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Could not sign in. Check your credentials and backend connection.");
    } finally {
      setLoginBusy(false);
    }
  }
  function signOut() {
    clearAuthSession();
    setAuthSession(null);
    setSection("Overview");
    setModal(null);
    setBackendStatus("offline");
    setBackendVehicles([]);
    setBackendDrivers([]);
    setBackendTrips([]);
  }
  async function addVehicle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget); const name = String(data.get("model") || "New fleet vehicle");
    const fuelType = String(data.get("fuel_type") || "DIESEL");
    const requiredLicenseType = String(data.get("required_license_type") || "HMV");
    const status = String(data.get("status") || "AVAILABLE");
    const maxCapacity = Number(data.get("capacity"));
    try {
      const result = await backendRequest<{ vehicle_id: string }>("api/vehicle/add", {
        method: "POST",
        body: JSON.stringify({ vehicle_model: name, max_capacity: maxCapacity, status, fuel_type: fuelType, required_license_type: requiredLicenseType, lat: Number(data.get("latitude")), lon: Number(data.get("longitude")) }),
      });
      const vehicle = toVehicle({ vehicle_id: result.vehicle_id, vehicle_model: name, max_capacity: maxCapacity, status, fuel_type: fuelType, required_license_type: requiredLicenseType });
      setVehicles(prev => [...prev, vehicle]);
      setBackendVehicles(prev => [...prev, {
        vehicle_id: result.vehicle_id,
        vehicle_model: name,
        max_capacity: maxCapacity,
        status,
        fuel_type: fuelType,
        required_license_type: requiredLicenseType,
        location: { lat: Number(data.get("latitude")), lon: Number(data.get("longitude")) },
      }]);
      setModal(null); setQuery(""); setFilter("All statuses"); notify(`${name} saved to the fleet backend`);
    } catch (error) {
      notify(`Could not add vehicle: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }
  async function addRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    if (modal === "Drivers") {
      const name = String(data.get("name") || "New driver");
      const payload = { name, contact: String(data.get("contact") || ""), license: String(data.get("licence") || ""), license_type: String(data.get("license_type") || "HMV"), experience_years: Number(data.get("experience") || 0), status: "AVAILABLE" };
      try {
        const result = await backendRequest<{ "driver Id": string }>("api/drivers/add", { method: "POST", body: JSON.stringify(payload) });
        setDrivers(prev => [toDriver({ driver_id: result["driver Id"], ...payload }), ...prev]);
        setBackendDrivers(prev => [{ driver_id: result["driver Id"], ...payload }, ...prev]);
        notify(`${name} saved to the driver backend`);
      } catch (error) {
        notify(`Could not add driver: ${error instanceof Error ? error.message : "backend request failed"}`);
        return;
      }
    }
    if (modal === "Trips") {
      const requestId = window.crypto.randomUUID();
      const payload = {
        request_id: requestId,
        weight: Number(data.get("weight")),
        pickup: { lat: Number(data.get("pickup_lat")), lon: Number(data.get("pickup_lon")) },
        drop: { lat: Number(data.get("drop_lat")), lon: Number(data.get("drop_lon")) },
        priority: String(data.get("priority") || "MEDIUM"),
      };
      try {
        const result = await backendRequest<AssignmentResponse>("api/trip/assign?reserve=true", { method: "POST", body: JSON.stringify(payload) });
        const assignment = result.assignments[0];
        const assignedVehicle = vehicles.find(vehicle => vehicle.id === assignment?.vehicle_id);
        const assignedDriver = drivers.find(driver => driver.id === assignment?.driver_id);
        const route = result.routes.find(item => item.vehicle_id === assignment?.vehicle_id);
        const tripId = result.trip_ids[0];
        if (!result.reserved || !tripId) throw new Error("The engine assigned a vehicle but did not save a trip record.");
        const newTrip: Trip = {
          id: tripId,
          vehicle: assignedVehicle?.name ?? assignment.vehicle_id,
          route: `${payload.pickup.lat.toFixed(2)}, ${payload.pickup.lon.toFixed(2)} → ${payload.drop.lat.toFixed(2)}, ${payload.drop.lon.toFixed(2)}`,
          driver: assignedDriver?.name ?? assignment.driver_id,
          status: "Scheduled",
          eta: "To be confirmed",
          distance: `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(route?.total_km ?? 0)} km`,
          fuel: assignedVehicle?.level == null ? "—" : `${assignedVehicle.level}%`,
          serviceDate: new Date().toISOString().slice(0, 10),
        };
        setTrips(prev => [newTrip, ...prev]);
        const plannedStops = (route?.stops ?? [])
          .filter(stop => stop.request_id === requestId)
          .map((stop, sequence) => ({ sequence, type: stop.type, lat: stop.lat, lon: stop.lon, cumulative_km: stop.cumulative_km }));
        setBackendTrips(prev => [{
          trip_id: tripId,
          vehicle_id: assignment.vehicle_id,
          driver_id: assignment.driver_id,
          status: "DRAFT",
          weight: payload.weight,
          pickup: payload.pickup,
          drop: payload.drop,
          stops: plannedStops,
          route_total_km: route?.distance_m ? route.distance_m / 1000 : route?.total_km ?? 0,
          geometry: route?.geometry ?? [],
          route_duration_s: route?.duration_s ?? null,
          eta_at: route?.duration_s ? new Date(Date.now() + route.duration_s * 1000).toISOString() : null,
          route_source: route?.source ?? null,
        }, ...prev]);
        setEngineReady(true);
        try {
          const savedTrips = await getTrips();
          setBackendTrips(savedTrips);
          setTrips(savedTrips.map(trip => toTrip(trip, vehicles, drivers)));
        } catch { /* The assignment response already contains the saved trip ID. */ }
        notify(`Trip assigned to ${newTrip.vehicle} with ${newTrip.driver}`);
      } catch (error) {
        notify(`Could not assign trip: ${error instanceof Error ? error.message : "backend request failed"}`);
        return;
      }
    }
    setModal(null); setQuery(""); setFilter("All statuses");
  }
  async function removeVehicle(vehicle: Vehicle) {
    if (!vehicle.backendManaged) { notify("Sample vehicles cannot be deleted from the backend."); return; }
    if (!window.confirm(`Delete ${vehicle.name} from the fleet? This cannot be undone.`)) return;
    try {
      await deleteVehicle(vehicle.id);
      setVehicles(prev => prev.filter(v => v.id !== vehicle.id));
      setBackendVehicles(prev => prev.filter(v => v.vehicle_id !== vehicle.id));
      setSelectedVehicle(current => current?.id === vehicle.id ? null : current);
      notify(`${vehicle.name} deleted`);
    } catch (error) {
      notify(`Could not delete vehicle: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }
  async function removeDriver(driver: Driver) {
    if (!driver.backendManaged) { notify("Sample drivers cannot be deleted from the backend."); return; }
    if (!window.confirm(`Delete ${driver.name} from the driver directory? This cannot be undone.`)) return;
    try {
      await deleteDriver(driver.id);
      setDrivers(previous => previous.filter(item => item.id !== driver.id));
      setBackendDrivers(previous => previous.filter(item => item.driver_id !== driver.id));
      notify(`${driver.name} deleted`);
    } catch (error) {
      notify(`Could not delete driver: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }
  const navTo = (next: Section) => {
    if (!allowedSections.includes(next)) {
      if (role) notify(`${role} accounts do not have access to ${next}.`);
      return;
    }
    setSection(next);
    setQuery("");
    setFilter("All statuses");
    setNavbarVisible(true);
    previousScrollTop.current = 0;
    contentPaneRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (!authReady) return <main className={`app-frame ${dark ? "theme-dark" : ""}`}><div className="auth-loading">Restoring your Wayfinder session…</div></main>;
  if (!authSession) return <LoginScreen dark={dark} error={loginError} busy={loginBusy} onSubmit={submitLogin}/>;

  return <main className={`app-frame ${dark ? "theme-dark" : ""} ${section === "Costing" ? "printing-costing" : ""}`}>
    <section className="main-area">
      <header className={`topbar floating-navbar ${navbarVisible ? "navbar-visible" : "navbar-hidden"}`}>
        <a className="floating-brand" href="#overview" aria-label="Wayfinder overview" onClick={event => { event.preventDefault(); navTo("Overview"); }}><span className="brand-mark"><Icon name="route" size={19}/></span><span>wayfinder<span className="brand-period">.</span></span></a>
        <nav ref={floatingNavRef} className="floating-nav" aria-label="Workspace navigation">{visibleNav.map(item => <button type="button" key={item.label} className={`floating-nav-link ${section === item.label ? "active" : ""}`} aria-current={section === item.label ? "page" : undefined} onClick={() => navTo(item.label)}>{item.label}</button>)}</nav>
        <div className="top-actions"><span className="connection" aria-live="polite"><i/>{backendStatus === "connecting" ? "Connecting to backend" : backendStatus === "connected" ? "Backend connected" : backendStatus === "partial" ? "Backend partially available" : "Backend unavailable · sample data"}</span><button className="icon-button theme-toggle" aria-label="Toggle color theme" aria-pressed={dark} onClick={() => setDark(!dark)}><Icon name={dark ? "sun" : "moon"}/></button><button className="icon-button notification-button" aria-label="Notifications" onClick={() => notify("You’re all caught up")}><Icon name="bell"/><i/></button><span className="top-divider"/><span className="top-role">{role}</span><button type="button" className="top-user" onClick={signOut} aria-label={`Sign out ${userName}`} title="Sign out"><Avatar initials={userInitials} tint="teal"/><span>Sign out</span></button></div>
      </header>
      <div className="content" ref={contentPaneRef} onScroll={handleContentScroll}>
        <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/>SATURDAY, NOVEMBER 28, 2026</div><h1>{section === "Overview" ? "Control center" : section}</h1><p>{section === "Overview" ? "Live work, queued assignments, blocked requests and fleet alerts." : section === "Live map" ? "Registered vehicle locations and saved trip routes across your network." : section === "RBAC" ? "Manage workspace access and role permissions." : section === "Costing" ? "Review fuel spend, tune vehicle assumptions and estimate trip costs." : `Manage your ${section.toLowerCase()} across the Northstar network.`}</p></div><div className="heading-actions"><div className="date-chip"><Icon name="clock" size={15}/>Last updated <strong>just now</strong></div>{((section === "Vehicles" && canManageVehicles) || (section === "Drivers" && canManageDrivers) || (section === "Trips" && canManageTrips)) && <button className="button-primary" onClick={() => setModal(section)}><Icon name="plus" size={17}/>Add {section === "Vehicles" ? "vehicle" : section === "Drivers" ? "driver" : "trip"}</button>}</div></div>

        {section === "Overview" && <>
          <div className="stats-grid">
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Fleet vehicles</span><span className="stat-icon navy-icon"><Icon name="truck"/></span></div><div className="stat-value">{dashboardVehicleCount} <span className="stat-change positive">{liveDataLoaded ? "Live" : "↑ 2"}</span></div><div className="stat-foot">{liveDataLoaded ? "Fleet directory" : "vs. last month"} <span className="foot-sep">·</span> <strong>{dashboardAvailableVehicles} available</strong></div><div className="mini-bars" aria-label="Fleet use by week, last 12 weeks">{[45,58,44,74,57,82,63,54,70,91,64,76].map((height,index)=><i key={index} title={`Week ${index+1}: ${height}% fleet utilisation`} style={{height:`${height}%`}}/>)}</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Drivers on duty</span><span className="stat-icon ocean-icon"><Icon name="users"/></span></div><div className="stat-value">{dashboardDriversOnDuty} <span className="stat-change positive">{liveDataLoaded ? "Live" : "↑ 3"}</span></div><div className="stat-foot">of {liveDataLoaded ? drivers.length : 22} total drivers <span className="foot-sep">·</span> <strong>{dashboardDriversOnLeave} on leave</strong></div><div className="avatar-stack">{(liveDataLoaded ? drivers.filter(driver => driver.status === "Available" || driver.status === "On trip").slice(0, 3).map(driver => driver.initials) : ["AM", "PN", "KS"]).map((initials,index)=><Avatar key={initials} initials={initials} tint={index===1?"teal":index===2?"gold":"blue"}/>)}<Avatar initials={`+${Math.max(0,dashboardDriversOnDuty-3)}`} tint="pale"/></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Active trips</span><span className="stat-icon teal-icon"><Icon name="route"/></span></div><div className="stat-value">{dashboardActiveTrips} <span className="stat-change neutral-change">{liveDataLoaded ? "Saved" : "On schedule"}</span></div><div className="stat-foot">{dashboardTripsInProgress} in progress <strong>· {dashboardTripsScheduled} scheduled</strong></div><div className="trip-progress"><span style={{width:`${dashboardTripsInProgress ? 67 : 0}%`}}/><span style={{width:`${dashboardTripsScheduled ? 40 : 0}%`}}/><span style={{width:`${dashboardActiveTrips ? 83 : 0}%`}}/><span style={{width:`${dashboardActiveTrips ? 55 : 0}%`}}/></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Fleet utilisation</span><span className="stat-icon charcoal-icon"><Icon name="grid"/></span></div><div className="stat-value">{dashboardUtilisation}<span className="value-unit">%</span><span className="stat-change positive">{overviewPerformance?.change_percent == null ? (liveDataLoaded ? "Live" : "↑ 4.2%") : `${overviewPerformance.change_percent >= 0 ? "↑" : "↓"} ${Math.abs(overviewPerformance.change_percent).toFixed(1)}%`}</span></div><div className="stat-foot">{overviewPerformance ? `Historical average · last ${overviewPerformance.period} days` : <>Vehicles currently <strong>on trip</strong></>}</div><div className="util-track"><span style={{width:`${dashboardUtilisation}%`}}/></div></article>
          </div>
          <ControlCenter requests={dispatchRequests} activeTrips={backendTrips.filter(trip=>trip.status==="ONGOING")} canDispatch={canManageTrips} onRetry={async id=>{await retryDispatchRequest(id); setDispatchRequests(await getDispatchRequests()); notify("Request queued for another assignment attempt");}} onRequestAccepted={async()=>setDispatchRequests(await getDispatchRequests())}/>
          <div className="insight-shortcuts" aria-label="Fleet insights">
            <button onClick={()=>setInsight("utilisation")}><span className="insight-glyph"><Icon name="route" size={16}/></span><span><strong>Utilisation trend</strong><small>76% · up 4.2% this week</small></span><Icon name="arrow" size={15}/></button>
            <button onClick={()=>setInsight("fatigue")}><span className="insight-glyph"><Icon name="clock" size={16}/></span><span><strong>Driver fatigue</strong><small>1 driver needs a break</small></span><Icon name="arrow" size={15}/></button>
            <button onClick={()=>setInsight("fuel")}><span className="insight-glyph"><Icon name="fuel" size={16}/></span><span><strong>Fuel watchlist</strong><small>2 vehicles below 25%</small></span><Icon name="arrow" size={15}/></button>
            <button onClick={()=>setInsight("alerts")}><span className="insight-glyph alert-glyph"><Icon name="bell" size={16}/></span><span><strong>Fleet alerts</strong><small>3 recent events · 1 urgent</small></span><Icon name="arrow" size={15}/></button>
          </div>
          <div className="overview-grid"><section className="panel map-panel"><div className="panel-heading"><div><div className="panel-title">Live fleet activity <span className="tiny-live"><i/>LIVE</span></div><p>Registered vehicle locations and saved trips</p></div><button className="subtle-button" onClick={() => navTo("Live map")}>Full map <Icon name="arrow" size={15}/></button></div><iframe ref={simulationFrameRef} className="overview-simulation-map" src={`${simulationBaseUrl}/?mode=backend&compact=1`} title="Backend fleet map preview" referrerPolicy="strict-origin-when-cross-origin" onLoad={sendBackendFleetToSimulation}/><div className="overview-map-footer"><span>{backendVehicles.length} saved vehicles</span><span>{activeMapRouteCount} active routes</span><button type="button" onClick={() => navTo("Live map")}>Open interactive map <Icon name="arrow" size={14}/></button></div></section>
            <section className="panel schedule-panel"><div className="panel-heading"><div><div className="panel-title">Today&apos;s schedule</div><p>Upcoming arrivals and departures</p></div><button className="more-button" aria-label="Schedule options" onClick={() => navTo("Trips")}><Icon name="more"/></button></div><div className="schedule-date"><span className="calendar-day">28</span><span><strong>Saturday</strong><small>November 2026</small></span><button className="subtle-button">Today <Icon name="down" size={14}/></button></div><div className="schedule-list">{dashboardSchedule.map((x,index)=><div className="schedule-item" key={`${x.time}-${index}`}><div className="schedule-time">{x.time}<small>{x.meridiem}</small></div><div className={`schedule-rail rail-${x.tone}`}><i/></div><div className="schedule-info"><div><strong>{x.title}</strong><span className={`schedule-tag tag-${x.tone}`}>{x.tag}</span></div><p>{x.desc}</p></div></div>)}</div><button className="schedule-link" onClick={() => navTo("Trips")}>View trip schedule <Icon name="arrow" size={15}/></button></section></div>
          <FleetTable vehicles={filteredVehicles.slice(0, 5)} onView={() => navTo("Vehicles")} onSelectVehicle={setSelectedVehicle} onRemove={removeVehicle} canManage={canManageVehicles}/>
        </>}

        {section === "Live map" && <section className="panel full-map-panel"><div className="panel-heading"><div><div className="panel-title">Fleet locations <span className="tiny-live"><i/>BACKEND</span></div><p>Saved vehicle locations and assigned trip routes · refreshes every 15 seconds</p></div><div className="map-actions"><span>{backendVehicles.length} vehicles</span><span>{activeMapRouteCount} active routes</span>{canManageVehicles&&<button className="button-secondary" type="button" onClick={()=>setModal("Vehicles")}>Add vehicle</button>}{canManageTrips&&<button className="button-primary" type="button" onClick={()=>setModal("Trips")}>Plan trip</button>}</div></div><iframe ref={simulationFrameRef} className="simulation-map-frame" src={`${simulationBaseUrl}/?mode=backend`} title="Interactive fleet map showing backend vehicles and saved trip routes" referrerPolicy="strict-origin-when-cross-origin" onLoad={sendBackendFleetToSimulation}/><div className="simulation-map-footer"><span>{role === "ADMIN" || role === "MANAGER" ? "Create a vehicle or plan a trip to update this map." : "Map access is read-only for your role."}</span><span>Map data is supplied by your dashboard session.</span></div></section>}

        {section === "Vehicles" && <FleetTable vehicles={filteredVehicles} onView={() => setModal("Vehicles")} onSelectVehicle={setSelectedVehicle} onRemove={removeVehicle} canManage={canManageVehicles} standalone query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} sort={() => setSort(!sort)} sortAsc={sort}/>}
        {section === "Drivers" && <DataPanel title="Driver directory" subtitle={`${filteredDrivers.length} drivers in your fleet`} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses","Available","On trip","On leave","Suspended"]} empty={filteredDrivers.length===0} onClear={()=>{setQuery("");setFilter("All statuses")}}><table><thead><tr><th>DRIVER</th><th>CONTACT</th><th>LICENCE</th><th>EXPERIENCE</th><th>FATIGUE</th><th>STATUS</th><th/></tr></thead><tbody>{filteredDrivers.map(d=><tr key={d.id}><td><div className="person-cell"><Avatar initials={d.initials}/><span><strong>{d.name}</strong><small>{d.id}</small></span></div></td><td>{d.contact}</td><td>{d.licence}</td><td>{d.experience} years</td><td><Badge tone={StatusTone(d.fatigue)}>{d.fatigue}</Badge></td><td><Badge tone={StatusTone(d.status)}>{d.status}</Badge></td><td><button className="more-button" onClick={()=>notify(`${d.name} · ${d.contact}`)} aria-label={`Details for ${d.name}`}><Icon name="more"/></button>{canManageDrivers && <button type="button" className="more-button remove-row-button" onClick={()=>void removeDriver(d)} aria-label={`Delete ${d.name}`}>Delete</button>}</td></tr>)}</tbody></table></DataPanel>}
        {section === "Trips" && <TripsPanel trips={filteredTrips} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} engineReady={engineReady} canManage={canManageTrips} onLifecycle={async(id,action)=>{await updateTripLifecycle(id,action);const [savedTrips,requests,vehicles]=await Promise.all([getTrips(),getDispatchRequests(),getVehicles()]);setBackendTrips(savedTrips);setTrips(savedTrips.map(trip=>toTrip(trip,vehicles.map(toVehicle),drivers)));setDispatchRequests(requests);setBackendVehicles(vehicles);setVehicles(vehicles.map(toVehicle));notify(action==="start"?"Trip started":"Trip completed; resources released");}}/>}
        {section === "Maintenance" && <MaintenancePanel vehicles={backendVehicles} canManage={role === "ADMIN" || role === "MANAGER" || role === "HR"} notify={notify}/>}
        {section === "Costing" && <CostingPanel vehicles={vehicles} trips={trips} dark={dark} canEdit={canEditCosting}/>}
        {section === "RBAC" && role === "ADMIN" && <RBACPanel user={authSession.user} notify={notify}/>}
      </div>
      <footer className="page-footer"><span>© 2026 Northstar Logistics</span><span><i/>{backendStatus === "connected" ? "Vehicles, drivers and trips loaded from Flask" : backendStatus === "partial" ? "Some fleet lists use sample data" : "Sample fleet data · backend not connected"}</span><a href="#help" onClick={e=>{e.preventDefault();notify("Help center is coming soon")}}>Help & feedback <Icon name="arrow" size={12}/></a></footer>
    </section>
    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null)}}>
      <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="entry-modal-title" onSubmit={modal === "Vehicles" ? addVehicle : addRecord}>
        <div className="modal-head"><div><span className="modal-icon"><Icon name={modal === "Vehicles" ? "truck" : modal === "Drivers" ? "users" : "route"}/></span><div><h2 id="entry-modal-title">Add a {modal === "Vehicles" ? "vehicle" : modal === "Drivers" ? "driver" : "trip"}</h2><p>{modal === "Vehicles" ? "Save a vehicle using the backend fleet fields." : modal === "Drivers" ? "Add a driver to the backend directory." : "The engine will select a vehicle and compatible available driver for this load."}</p></div></div><button type="button" className="icon-button" onClick={()=>setModal(null)} aria-label="Close dialog"><Icon name="close"/></button></div>
        {modal === "Vehicles" ? <>
          <label>Vehicle model<input name="model" placeholder="e.g. Tata Prima 5530.S" required autoFocus/></label>
          <div className="form-row"><label>Max capacity (kg)<input name="capacity" type="number" min="1" step="1" placeholder="e.g. 16000" required/></label><label>Fuel type<select name="fuel_type" defaultValue="DIESEL"><option value="DIESEL">Diesel</option><option value="PETROL">Petrol</option><option value="CNG">CNG</option><option value="EV">Electric</option></select></label></div>
          <div className="form-row"><label>Required driver licence<select name="required_license_type" defaultValue="HMV"><option value="LMV">LMV</option><option value="HMV">HMV</option><option value="TRANS">TRANS</option><option value="MCWG">MCWG</option></select></label><label>Status<select name="status" defaultValue="AVAILABLE"><option value="AVAILABLE">Available</option><option value="ON_DELIVERY">On delivery</option><option value="MAINTENANCE">Maintenance</option></select></label></div>
          <div className="form-row"><label>Latitude<input name="latitude" type="number" min="-90" max="90" step="any" placeholder="12.9716" required/></label><label>Longitude<input name="longitude" type="number" min="-180" max="180" step="any" placeholder="77.5946" required/></label></div>
          <div className="modal-note"><Icon name="pin" size={15}/> The backend requires a GPS location; registration numbers and live fuel levels are not stored by this API.</div>
        </> : modal === "Drivers" ? <>
          <label>Driver name<input name="name" placeholder="e.g. Meera Iyer" required autoFocus/></label>
          <div className="form-row"><label>Contact number<input name="contact" placeholder="+91 98765 43210" required/></label><label>Years of experience<input name="experience" type="number" min="0" step="1" placeholder="5" required/></label></div>
          <div className="form-row"><label>Licence type<select name="license_type" defaultValue="HMV"><option>HMV</option><option>LMV</option><option>TRANS</option><option>MCWG</option></select></label><label>Licence number<input name="licence" placeholder="KA-0120240001" required/></label></div>
          <div className="modal-note"><Icon name="users" size={15}/> Fatigue data is not provided by the driver API and will show as not reported.</div>
        </> : <>
          <label>Load weight (kg)<input name="weight" type="number" min="0.01" step="any" placeholder="e.g. 1200" required autoFocus/></label>
          <div className="form-row"><label>Pickup latitude<input name="pickup_lat" type="number" min="-90" max="90" step="any" placeholder="12.9716" required/></label><label>Pickup longitude<input name="pickup_lon" type="number" min="-180" max="180" step="any" placeholder="77.5946" required/></label></div>
          <div className="form-row"><label>Drop latitude<input name="drop_lat" type="number" min="-90" max="90" step="any" placeholder="13.0827" required/></label><label>Drop longitude<input name="drop_lon" type="number" min="-180" max="180" step="any" placeholder="80.2707" required/></label></div>
          <label>Priority<select name="priority" defaultValue="MEDIUM"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option></select></label>
          <div className="modal-note"><Icon name="route" size={15}/> The engine assigns one compatible available driver to each truck used for this request.</div>
        </>}
        <div className="modal-actions"><button type="button" className="button-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="button-primary" type="submit"><Icon name="plus" size={16}/>{modal === "Trips" ? "Optimize & assign trip" : `Add ${modal === "Vehicles" ? "vehicle" : "driver"}`}</button></div>
      </form>
    </div>}
    {selectedVehicle && <VehicleDetailsDrawer vehicle={selectedVehicle} trips={trips} onClose={()=>setSelectedVehicle(null)}/>}
    {insight && <InsightModal kind={insight} onClose={()=>setInsight(null)} onNavigate={navTo}/>}
    {toast && <div className="toast" role="status" aria-live="polite"><span className="toast-check">✓</span>{toast}</div>}
  </main>;
}

function ControlCenter({requests,activeTrips,canDispatch,onRetry,onRequestAccepted}:{requests:DispatchRequest[];activeTrips:BackendTrip[];canDispatch:boolean;onRetry:(id:string)=>Promise<void>;onRequestAccepted:()=>Promise<void>}) {
  const [showForm,setShowForm]=useState(false);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const open=requests;
  const blocked=requests.filter(item=>item.status==="BLOCKED");
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError("");
    const form=event.currentTarget;
    const data=new FormData(form);
    const requestId=window.crypto.randomUUID();
    try{
      await backendRequest("api/trip/requests",{method:"POST",body:JSON.stringify({request_id:requestId,weight:Number(data.get("weight")),pickup:{lat:Number(data.get("pickup_lat")),lon:Number(data.get("pickup_lon"))},drop:{lat:Number(data.get("drop_lat")),lon:Number(data.get("drop_lon"))},priority:String(data.get("priority"))})});
      form.reset();setShowForm(false);await onRequestAccepted();
    }catch(err){setError(err instanceof Error?err.message:"Request could not be queued");}finally{setBusy(false);}
  };
  return <section className="panel data-panel" aria-label="Dispatch control center">
    <div className="panel-heading"><div><div className="panel-title">Dispatch control center</div><p>Requests are batched for automatic assignment; retry blocked work or dispatch manually from Trips.</p></div>{canDispatch&&<button className="button-primary compact" onClick={()=>setShowForm(value=>!value)}><Icon name="plus" size={15}/>{showForm?"Close intake":"Queue request"}</button>}</div>
    {showForm&&<form className="table-toolbar" onSubmit={submit}><input name="weight" type="number" min="0.01" step="any" placeholder="Load kg" required/><input name="pickup_lat" type="number" step="any" placeholder="Pickup lat" required/><input name="pickup_lon" type="number" step="any" placeholder="Pickup lon" required/><input name="drop_lat" type="number" step="any" placeholder="Drop lat" required/><input name="drop_lon" type="number" step="any" placeholder="Drop lon" required/><select name="priority"><option>MEDIUM</option><option>HIGH</option><option>URGENT</option><option>LOW</option></select><button className="button-primary compact" disabled={busy}>{busy?"Queueing…":"Submit request"}</button>{error&&<span role="alert">{error}</span>}</form>}
    <div className="stats-grid"><article className="stat-card"><div className="stat-label">Active work</div><div className="stat-value">{activeTrips.length}</div><div className="stat-foot">Trips currently active</div></article><article className="stat-card"><div className="stat-label">Upcoming assignments</div><div className="stat-value">{requests.filter(item=>["RECEIVED","PLANNED","ASSIGNED"].includes(item.status)).length}</div><div className="stat-foot">Queued, planning, or assigned</div></article><article className="stat-card"><div className="stat-label">Blocked requests</div><div className="stat-value">{blocked.length}</div><div className="stat-foot">Review reason and retry when resources change</div></article><article className="stat-card"><div className="stat-label">Fleet alerts</div><div className="stat-value">{blocked.length}</div><div className="stat-foot">Blocked dispatches need attention</div></article></div>
    <div className="table-scroll"><table><thead><tr><th>REQUEST</th><th>LOAD</th><th>PRIORITY</th><th>STATUS</th><th>ASSIGNMENT / REASON</th><th>OPERATOR</th></tr></thead><tbody>{open.slice(0,10).map(item=><tr key={item.request_id}><td><strong>{item.request_id.slice(0,12)}</strong></td><td>{new Intl.NumberFormat("en-IN").format(item.weight)} kg</td><td>{item.priority}</td><td><Badge tone={item.status==="BLOCKED"?"red":item.status==="ACTIVE"?"teal":"blue"}>{item.status}</Badge></td><td>{item.reason || (item.vehicle_id?`${item.vehicle_id} · ${item.driver_id??"driver pending"}`:"Awaiting engine result")}</td><td>{item.status==="BLOCKED"&&canDispatch?<button type="button" className="button-secondary compact" onClick={()=>void onRetry(item.request_id)}>Retry</button>:item.status==="ASSIGNED"?<span>Manual start available in trip operations</span>:"—"}</td></tr>)}</tbody></table>{!open.length&&<div className="empty-state"><strong>No incoming dispatch requests</strong><p>Queue a request here or submit one from the producer through Kafka.</p></div>}</div>
  </section>;
}

function MaintenancePanel({vehicles,canManage,notify}:{vehicles:BackendVehicle[];canManage:boolean;notify:(message:string)=>void}) {
  const [records,setRecords]=useState<MaintenanceRecord[]>([]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const refresh=async()=>setRecords(await getMaintenanceRecords());
  useEffect(()=>{void getMaintenanceRecords().then(setRecords).catch(err=>setError(err instanceof Error?err.message:"Could not load maintenance"));},[]);
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setBusy(true);setError("");const form=event.currentTarget;const data=new FormData(form);
    try{await addMaintenanceRecord({vehicle_id:String(data.get("vehicle_id")),maintenance_type:String(data.get("maintenance_type")),description:String(data.get("description")),scheduled_date:String(data.get("scheduled_date"))});form.reset();await refresh();notify("Maintenance scheduled");}
    catch(err){setError(err instanceof Error?err.message:"Could not save maintenance record");}finally{setBusy(false);}
  };
  const setStatus=async(record:MaintenanceRecord,status:MaintenanceRecord["status"])=>{try{await updateMaintenanceStatus(record.maintenance_id,status);await refresh();notify(`Maintenance marked ${status.toLowerCase()}`);}catch(err){setError(err instanceof Error?err.message:"Could not update status");}};
  return <section className="panel data-panel"><div className="panel-heading"><div><div className="panel-title">Maintenance schedule</div><p>{records.length} records · vehicles in progress are removed from dispatch availability</p></div></div>
    {canManage&&<form className="table-toolbar" onSubmit={submit}><select name="vehicle_id" required defaultValue=""><option value="" disabled>Select vehicle</option>{vehicles.map(vehicle=><option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>{vehicle.vehicle_model}</option>)}</select><select name="maintenance_type"><option>ROUTINE</option><option>REPAIR</option><option>INSPECTION</option><option>EMERGENCY</option></select><input name="description" placeholder="Work description" required/><input name="scheduled_date" type="date" required/><button className="button-primary compact" disabled={busy}>{busy?"Saving…":"Schedule maintenance"}</button></form>}
    {error&&<div className="empty-state" role="alert">{error}</div>}
    <div className="table-scroll"><table><thead><tr><th>VEHICLE</th><th>TYPE / DESCRIPTION</th><th>SCHEDULED</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{records.map(record=><tr key={record.maintenance_id}><td>{record.vehicle?.vehicle_model??record.vehicle_id}</td><td><strong>{record.maintenance_type}</strong><small>{record.description}</small></td><td>{record.scheduled_date?new Date(record.scheduled_date).toLocaleDateString():"—"}</td><td><Badge tone={record.status==="IN_PROGRESS"?"red":record.status==="COMPLETED"?"teal":"blue"}>{record.status}</Badge></td><td>{canManage&&record.status!=="COMPLETED"&&record.status!=="CANCELLED"?<select aria-label={`Update maintenance for ${record.vehicle?.vehicle_model??record.vehicle_id}`} value={record.status} onChange={event=>void setStatus(record,event.target.value as MaintenanceRecord["status"])}><option>SCHEDULED</option><option>IN_PROGRESS</option><option>COMPLETED</option><option>CANCELLED</option></select>:"—"}</td></tr>)}</tbody></table>{!records.length&&!error&&<div className="empty-state"><strong>No maintenance scheduled</strong><p>Add work to keep maintenance status visible to dispatch.</p></div>}</div>
  </section>;
}

function VehicleDetailsDrawer({vehicle,trips,onClose}:{vehicle:Vehicle;trips:Trip[];onClose:()=>void}) {
  const drawerRef=useRef<HTMLElement>(null);
  const closeRef=useRef<HTMLButtonElement>(null);
  const closeHandler=useRef(onClose);
  const [fillUps,setFillUps]=useState<{id:string;date:string;fuel:string;distanceKm:number;quantity:number;amount:number;efficiency:number}[]>([]);
  closeHandler.current=onClose;
  useEffect(()=>{
    const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    closeRef.current?.focus();
    try {
      const saved=JSON.parse(window.localStorage.getItem("wayfinder-costing-fillups-v1")??"[]") as unknown;
      if(Array.isArray(saved)) setFillUps(saved.filter((item):item is {id:string;date:string;fuel:string;distanceKm:number;quantity:number;amount:number;efficiency:number}=>Boolean(item&&typeof item==="object"&&(item as {vehicleId?:unknown}).vehicleId===vehicle.id&&typeof (item as {id?:unknown}).id==="string"&&typeof (item as {date?:unknown}).date==="string"&&typeof (item as {fuel?:unknown}).fuel==="string"&&["distanceKm","quantity","amount","efficiency"].every(key=>typeof (item as Record<string,unknown>)[key]==="number"&&Number.isFinite((item as Record<string,number>)[key])))).slice(0,5));
    } catch { setFillUps([]); }
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();closeHandler.current();return;}
      if(event.key==="Tab"){
        const focusable=drawerRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])');
        if(!focusable?.length){event.preventDefault();return;}
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    document.addEventListener("keydown",onKeyDown);
    return ()=>{document.removeEventListener("keydown",onKeyDown);previousFocus?.focus();};
  },[vehicle.id]);
  const recentTrips=[...trips].filter(trip=>trip.vehicle===vehicle.name).sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate)).slice(0,4);
  const money=(amount:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(amount);
  return <div className="drawer-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section className="vehicle-drawer" role="dialog" aria-modal="true" aria-labelledby="vehicle-drawer-title" ref={drawerRef}>
    <header className="vehicle-drawer-head"><div><span className="eyebrow"><span className="eyebrow-line"/>VEHICLE DETAILS</span><h2 id="vehicle-drawer-title">{vehicle.name}</h2><p>{vehicle.id} · {vehicle.plate}</p></div><button ref={closeRef} type="button" className="icon-button" onClick={onClose} aria-label="Close vehicle details"><Icon name="close"/></button></header>
    <div className="vehicle-drawer-content">
      <section className="vehicle-detail-card"><div className="vehicle-detail-top"><span className="vehicle-cell-icon"><Icon name="truck" size={19}/></span><span><strong>{vehicle.model}</strong><small>{vehicle.capacity} max capacity</small></span><Badge tone={StatusTone(vehicle.status)}>{vehicle.status}</Badge></div><div className="vehicle-level-row"><span>{vehicle.fuel === "EV" ? "Battery" : `${vehicle.fuel} level`}</span><strong>{vehicle.level == null ? "Not reported" : `${vehicle.level}%`}</strong></div><div className="vehicle-level-track"><span style={{width:`${vehicle.level ?? 0}%`}}/></div><dl><div><dt>Required licence</dt><dd>{vehicle.requiredLicenseType ?? (vehicle.backendManaged ? "HMV" : "Not reported")}</dd></div><div><dt>Assigned driver</dt><dd>{vehicle.driver}</dd></div><div><dt>Current route</dt><dd>{vehicle.route}</dd></div></dl></section>
      <section className="vehicle-drawer-section"><div className="vehicle-section-heading"><h3>Recent trips</h3><span>{recentTrips.length}</span></div>{recentTrips.length?<div className="vehicle-history-list">{recentTrips.map(trip=><article key={trip.id}><span className="vehicle-history-icon"><Icon name="route" size={15}/></span><div><strong>{trip.route}</strong><small>{trip.id} · {trip.eta}</small></div><Badge tone={StatusTone(trip.status)}>{trip.status}</Badge></article>)}</div>:<div className="drawer-empty-state"><strong>No trips for this vehicle</strong><p>Assigned trips will show here.</p></div>}</section>
      <section className="vehicle-drawer-section"><div className="vehicle-section-heading"><h3>Fuel and charge history</h3><span>{fillUps.length}</span></div>{fillUps.length?<div className="vehicle-history-list">{fillUps.map(entry=><article key={entry.id}><span className="vehicle-history-icon"><Icon name="fuel" size={15}/></span><div><strong>{entry.date} · {money(entry.amount)}</strong><small>{entry.distanceKm.toLocaleString("en-IN")} km · {entry.quantity} {entry.fuel==="EV"?"kWh":entry.fuel==="CNG"?"kg":"L"} · {entry.efficiency.toFixed(2)} km per unit</small></div></article>)}</div>:<div className="drawer-empty-state"><strong>No fill-ups recorded</strong><p>Log a refuel or charge in Costing to build this history.</p></div>}</section>
    </div>
    <footer className="vehicle-drawer-footer"><span>Vehicle data shown from this demo workspace.</span><button className="button-secondary" type="button" onClick={onClose}>Done</button></footer>
  </section></div>;
}

function InsightModal({kind,onClose,onNavigate}:{kind:InsightKind;onClose:()=>void;onNavigate:(section:Section)=>void}) {
  const [range,setRange]=useState<"7d"|"30d">("7d");
  const [chart,setChart]=useState<"utilisation"|"trips">("utilisation");
  const [performance,setPerformance]=useState<FleetPerformance|null>(null);
  const [performanceLoading,setPerformanceLoading]=useState(true);
  const [performanceError,setPerformanceError]=useState<string|null>(null);
  const dialogRef=useRef<HTMLElement>(null);
  const closeRef=useRef<HTMLButtonElement>(null);
  const closeHandler=useRef(onClose);
  closeHandler.current=onClose;
  useEffect(()=>{
    const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    closeRef.current?.focus();
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();closeHandler.current();return;}
      if(event.key==="Tab"){
        const focusable=dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])');
        if(!focusable?.length){event.preventDefault();return;}
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    document.addEventListener("keydown",onKeyDown);
    return ()=>{document.removeEventListener("keydown",onKeyDown);previousFocus?.focus();};
  },[]);
  useEffect(()=>{
    if(kind!=="utilisation")return;
    let active=true;
    setPerformance(null);
    setPerformanceError(null);
    setPerformanceLoading(true);
    getFleetPerformance(chart,range==="7d"?7:30).then(result=>{
      if(active)setPerformance(result);
    }).catch(error=>{
      if(active)setPerformanceError(error instanceof Error?error.message:"Dashboard request failed");
    }).finally(()=>{
      if(active)setPerformanceLoading(false);
    });
    return ()=>{active=false;};
  },[kind,chart,range]);
  const title={utilisation:"Fleet performance",fatigue:"Driver fatigue watch",fuel:"Low fuel & battery",alerts:"Recent fleet alerts"}[kind];
  const series=performance?.data??[];
  const maxTripValue=Math.max(1,...series.map(point=>point.value));
  const chartStep=264/Math.max(1,series.length);
  const chartBarWidth=Math.min(18,chartStep*.62);
  const chartPoints=series.map((point,index)=>`${18+index*(264/Math.max(1,series.length-1))},${150-point.value*1.2}`).join(" ");
  const averageLabel=performance?(chart==="utilisation"?`${performance.average.toFixed(1)}%`:performance.average.toFixed(1)):"—";
  const changeLabel=performance?.change_percent==null?"No prior period data":`${performance.change_percent>=0?"↑":"↓"} ${Math.abs(performance.change_percent).toFixed(1)}% vs prior period`;
  const healthyMin=performance?.healthy_range?.min??65;
  const healthyMax=performance?.healthy_range?.max??85;
  const healthyTop=150-healthyMax*1.2;
  const healthyHeight=(healthyMax-healthyMin)*1.2;
  const performanceErrorMessage=performanceError?.includes("(404)")
    ? "The dashboard route returned 404. The Flask app must register dashboard_bp before this data is available."
    : performanceError;
  const dateLabel=(value:string)=>{
    const date=new Date(`${value}T00:00:00`);
    return range==="7d"?date.toLocaleDateString("en-IN",{weekday:"short"}).slice(0,1):String(date.getDate());
  };
  return <div className="modal-backdrop insight-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><section className="modal-card insight-modal" role="dialog" aria-modal="true" aria-labelledby="insight-title" ref={dialogRef}><header className="insight-head"><div><span className="eyebrow"><span className="eyebrow-line"/>FLEET INSIGHTS</span><h2 id="insight-title">{title}</h2><p>{kind==="utilisation"?"Historical fleet metrics from the dashboard API.":"Demo insight preview."}</p></div><button ref={closeRef} className="icon-button" aria-label="Close insights" onClick={onClose}><Icon name="close"/></button></header>
    {kind==="utilisation"&&<>
      <div className="insight-controls"><div className="insight-tabs"><button className={chart==="utilisation"?"chosen":""} aria-pressed={chart==="utilisation"} onClick={()=>setChart("utilisation")}>Utilisation</button><button className={chart==="trips"?"chosen":""} aria-pressed={chart==="trips"} onClick={()=>setChart("trips")}>Trips per day</button></div><div className="insight-tabs range-tabs"><button className={range==="7d"?"chosen":""} aria-pressed={range==="7d"} onClick={()=>setRange("7d")}>7 days</button><button className={range==="30d"?"chosen":""} aria-pressed={range==="30d"} onClick={()=>setRange("30d")}>30 days</button></div></div>
      {performance&&<div className="chart-summary"><strong>{averageLabel}</strong><span>{chart==="utilisation"?"average fleet utilisation":"average trips started per day"}</span><Badge tone="blue">{changeLabel}</Badge></div>}
      {performanceLoading&&<div className="dashboard-data-state" role="status"><strong>Loading fleet history</strong><span>Fetching the selected range from the dashboard API.</span></div>}
      {performanceErrorMessage&&<div className="dashboard-data-state" role="alert"><strong>Dashboard data unavailable</strong><span>{performanceErrorMessage}</span></div>}
      {!performanceLoading&&!performanceError&&performance&&<div className="trend-chart">{chart==="utilisation"?<svg viewBox="0 0 300 170" role="img" aria-label={"Fleet utilisation over " + range}><rect x="18" y={healthyTop} width="264" height={healthyHeight} rx="4" fill="rgba(36,123,160,.20)"/><line x1="18" y1={healthyTop} x2="282" y2={healthyTop} stroke="#247ba0" strokeDasharray="4 4"/><line x1="18" y1={healthyTop+healthyHeight} x2="282" y2={healthyTop+healthyHeight} stroke="#247ba0" strokeDasharray="4 4"/><polyline points={chartPoints} fill="none" stroke="#247ba0" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>{series.map((point,index)=><circle key={point.date} cx={18+index*(264/Math.max(1,series.length-1))} cy={150-point.value*1.2} r="2.5" fill="#fff" stroke="#247ba0" strokeWidth="2"/>)}<text x="20" y={healthyTop-6}>{healthyMax}%</text><text x="20" y={healthyTop+healthyHeight+13}>{healthyMin}%</text></svg>:<svg viewBox="0 0 300 170" role="img" aria-label={"Trips started per day over " + range}><line x1="18" y1="142" x2="282" y2="142" stroke="#fff" strokeOpacity=".35"/>{series.map((point,index)=>{const height=point.value>0?Math.max(2,point.value/maxTripValue*108):0;const x=18+index*chartStep+(chartStep-chartBarWidth)/2;const showDate=range==="7d"||index%5===0||index===series.length-1;return <g key={point.date}><rect x={x} y={142-height} width={chartBarWidth} height={height} rx="3" fill="#247ba0"/><text x={x+chartBarWidth/2} y="158" textAnchor="middle">{showDate?dateLabel(point.date):""}</text></g>;})}</svg>}</div>}
      {performance&&<div className="chart-legend"><span><i/> {chart==="utilisation"?"Fleet utilisation":"Trips started"}</span>{chart==="utilisation"&&<span><i className="band-key"/> Healthy range {healthyMin}–{healthyMax}%</span>}<button onClick={()=>{onClose();onNavigate("Vehicles")}}>View vehicles <Icon name="arrow" size={13}/></button></div>}
    </>}
    {kind==="fatigue"&&<div className="insight-split"><div className="fatigue-donut"><svg viewBox="0 0 120 120" role="img" aria-label="Fatigue levels: 2 low, 1 medium, 1 high"><circle cx="60" cy="60" r="43" fill="none" stroke="#247ba0" strokeWidth="15" strokeDasharray="135 270" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="43" fill="none" stroke="#fff" strokeWidth="15" strokeDasharray="68 270" strokeDashoffset="-135" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="43" fill="none" stroke="#e45d5d" strokeWidth="15" strokeDasharray="67 270" strokeDashoffset="-203" transform="rotate(-90 60 60)"/></svg><strong>4</strong><small>on-trip drivers</small></div><div className="fatigue-list"><div className="insight-list-title">Needs attention</div>{[{name:"Rohan Das",uptime:"8h 42m driving",break:"Last break · 4h ago",pct:88,tone:"danger"},{name:"Priya Nair",uptime:"6h 10m driving",break:"Last break · 2h ago",pct:62,tone:"warning"},{name:"Arjun Mehta",uptime:"3h 25m driving",break:"Last break · 55m ago",pct:31,tone:"normal"}].map(d=><div className="fatigue-row" key={d.name}><div><strong>{d.name}</strong><span>{d.uptime} · {d.break}</span></div><div className="fatigue-track"><i className={d.tone} style={{width:`${d.pct}%`}}/></div></div>)}</div></div>}
    {kind==="fuel"&&<><div className="fuel-threshold"><span>Fuel / battery level</span><span>Refuel threshold <b>25%</b></span></div><div className="watchlist">{[{name:"Sunrise Haul",id:"VH-2029 · Diesel",pct:23},{name:"Northstar",id:"VH-2038 · Diesel",pct:16},{name:"Green Mile",id:"VH-2041 · Battery",pct:42},{name:"Coastal Runner",id:"VH-2046 · Diesel",pct:91}].map(v=><div className="watch-row" key={v.name}><span><strong>{v.name}</strong><small>{v.id}</small></span><span className="watch-track"><i style={{width:`${v.pct}%`}}/><b/></span><strong className={v.pct<25?"watch-low":""}>{v.pct}%</strong></div>)}</div><div className="insight-footnote">Dashed marker shows the 25% fleet alert threshold.</div></>}
    {kind==="alerts"&&<div className="alert-feed">{[{time:"10:42 AM",title:"Low fuel warning",detail:"Sunrise Haul · VH-2029 · fuel at 23%",severity:"urgent"},{time:"10:18 AM",title:"Break recommended",detail:"Rohan Das · driving continuously for 4h 12m",severity:"warning"},{time:"09:51 AM",title:"Vehicle back online",detail:"Bluebird Express · VH-2048 · Bengaluru route",severity:"info"},{time:"09:16 AM",title:"Trip SOS resolved",detail:"Coastal Runner · support acknowledged",severity:"urgent"}].map((a,i)=><div className="alert-row" key={a.time}><span className={`alert-pin ${a.severity}`}/><span className="alert-stem" /><div><small>{a.time}</small><strong>{a.title}</strong><p>{a.detail}</p></div>{i===0&&<Badge tone="red">Urgent</Badge>}</div>)}</div>}
    <footer className="insight-modal-footer"><span>{kind==="utilisation"?(performanceLoading?"Loading dashboard API…":performanceError?"Dashboard API unavailable":"Source: dashboard API"):"Demo data shown for layout preview."}</span>{kind==="fatigue"&&<button onClick={()=>{onClose();onNavigate("Drivers")}}>Open drivers <Icon name="arrow" size={13}/></button>}{kind==="fuel"&&<button onClick={()=>{onClose();onNavigate("Vehicles")}}>Open vehicles <Icon name="arrow" size={13}/></button>}{kind==="alerts"&&<button onClick={()=>{onClose();onNavigate("Trips")}}>Open trips <Icon name="arrow" size={13}/></button>}</footer>
  </section></div>;
}

function TableToolbar({ query, setQuery, filter, setFilter, filters, action }: { query: string; setQuery: (s:string)=>void; filter: string; setFilter: (s:string)=>void; filters: string[]; action?: ReactNode }) { return <div className="table-toolbar"><label className="search-box"><Icon name="search" size={16}/><input aria-label="Search table rows by name, ID or route" placeholder="Search by name, ID or route..." value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="select-wrap"><Icon name="filter" size={15}/><select aria-label="Filter table by status" value={filter} onChange={e=>setFilter(e.target.value)}>{filters.map(f=><option key={f}>{f}</option>)}</select><Icon name="down" size={14}/></label>{action}</div>; }

function FleetTable({ vehicles, onView, onSelectVehicle, onRemove, canManage, standalone=false, query="", setQuery=()=>{}, filter="All statuses", setFilter=()=>{}, sort=()=>{}, sortAsc=true }: { vehicles: Vehicle[]; onView: ()=>void; onSelectVehicle:(v:Vehicle)=>void; onRemove:(v:Vehicle)=>void; canManage:boolean; standalone?:boolean; query?:string; setQuery?:(s:string)=>void; filter?:string; setFilter?:(s:string)=>void; sort?:()=>void; sortAsc?:boolean }) {
  const exportVehicles = () => downloadCsv("wayfinder-vehicles.csv", ["Vehicle ID", "Name", "Model", "Registration", "Status", "Powertrain", "Fuel or battery level", "Capacity", "Driver", "Route"], vehicles.map(v => [v.id, v.name, v.model, v.plate, v.status, v.fuel, v.level == null ? "Not reported" : `${v.level}%`, v.capacity, v.driver, v.route]));
  const toolbarActions = <div className="table-actions">{standalone&&<button className="button-secondary compact" onClick={exportVehicles}>Export CSV</button>}{standalone&&canManage&&<button className="button-primary compact" onClick={onView}><Icon name="plus" size={16}/>Add vehicle</button>}</div>;
  return <section className={`panel fleet-panel ${standalone ? "standalone-table" : ""}`}><div className="panel-heading"><div><div className="panel-title">{standalone ? "Vehicle directory" : "Fleet overview"}</div><p>{standalone ? `${vehicles.length} vehicles shown` : "A snapshot of your active vehicles"}</p></div>{!standalone && <button className="subtle-button" onClick={onView}>All vehicles <Icon name="arrow" size={15}/></button>}</div>{standalone&&<TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses","Available","On trip","Maintenance"]} action={toolbarActions}/>}<div className="table-scroll"><table><thead><tr><th>VEHICLE / MODEL</th><th>REGISTRATION</th><th aria-sort={sortAsc ? "ascending" : "descending"}><button className="sort-button" aria-label={`Sort vehicles by name ${sortAsc ? "descending" : "ascending"}`} onClick={sort}>VEHICLE NAME <span aria-hidden="true">{sortAsc?"↑":"↓"}</span></button></th><th>STATUS</th><th>FUEL</th><th>CAPACITY</th><th>DETAILS</th></tr></thead><tbody>{vehicles.map(v=><tr key={v.id}><td><div className="vehicle-cell"><span className={`vehicle-cell-icon ${v.fuel === "EV" ? "ev-icon" : ""}`}><Icon name="truck" size={17}/></span><span><strong>{v.model}</strong><small>{v.id}</small></span></div></td><td className="registration">{v.plate}</td><td><button className="details-link" onClick={()=>onSelectVehicle(v)} aria-label={`View details for ${v.name}`}>{v.name}</button></td><td><Badge tone={StatusTone(v.status)}>{v.status}</Badge></td><td><div className="fuel-cell"><span className={`fuel-track ${v.level != null && v.level < 25 ? "fuel-low" : ""}`}><i style={{width:`${v.level ?? 0}%`}}/></span><span>{v.fuel === "EV" ? "Battery" : v.fuel} · {v.level == null ? "Not reported" : `${v.level}%`}</span></div></td><td>{v.capacity}</td><td><div className="row-actions"><button className="more-button" aria-label={`View details for ${v.name}`} onClick={()=>onSelectVehicle(v)}><Icon name="more"/></button>{canManage&&<button className="more-button remove-row-button" aria-label={`Remove ${v.name}`} onClick={()=>onRemove(v)}>Remove</button>}</div></td></tr>)}</tbody></table>{vehicles.length===0&&<div className="empty-state"><span><Icon name="search"/></span><strong>No vehicles match these filters</strong><p>Change the search phrase or choose a different status.</p><button className="button-secondary" onClick={()=>{setQuery("");setFilter("All statuses")}}>Clear search and filters</button></div>}</div><div className="table-pagination"><span>Showing <strong>{vehicles.length}</strong> vehicles</span><div><button disabled aria-label="Previous page">← Previous</button><button disabled aria-label="Next page">Next →</button></div></div></section>;
}

function DataPanel({ title, subtitle, query, setQuery, filter, setFilter, filters, children, empty=false, onClear }: {title:string;subtitle:string;query:string;setQuery:(s:string)=>void;filter:string;setFilter:(s:string)=>void;filters:string[];children:ReactNode;empty?:boolean;onClear?:()=>void}) { return <section className="panel data-panel"><div className="panel-heading"><div><div className="panel-title">{title}</div><p>{subtitle}</p></div></div><TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={filters}/><div className="table-scroll">{empty?<div className="empty-state"><strong>No drivers match these filters</strong><p>Try a different name or status.</p><button className="button-secondary" onClick={onClear}>Clear search and filters</button></div>:children}</div><div className="table-pagination"><span>{subtitle}</span><div><button disabled aria-label="Previous page">← Previous</button><button disabled aria-label="Next page">Next →</button></div></div></section>; }

function TripsPanel({trips,query,setQuery,filter,setFilter,engineReady,canManage,onLifecycle}:{trips:Trip[];query:string;setQuery:(s:string)=>void;filter:string;setFilter:(s:string)=>void;engineReady:boolean|null;canManage:boolean;onLifecycle:(id:string,action:"start"|"complete")=>Promise<void>}) {
  const [tab,setTab]=useState("Current");
  const [sortKey,setSortKey]=useState<"vehicle"|"route"|"driver"|"status"|"eta"|"distance">("eta");
  const [sortAsc,setSortAsc]=useState(true);
  const currentCount=trips.filter(trip=>trip.status!=="Completed").length;
  const completedCount=trips.filter(trip=>trip.status==="Completed").length;
  const inProgressCount=trips.filter(trip=>trip.status==="In progress").length;
  const scheduledCount=trips.filter(trip=>trip.status==="Scheduled").length;
  const rows=trips.filter(t=>tab==="Current"?t.status!=="Completed":t.status==="Completed").sort((a,b)=>{
    const sortableValue=(trip:Trip)=>{
      if(sortKey==="distance") return Number.parseFloat(trip.distance.replace(/,/g,""))||0;
      if(sortKey==="eta"){
        const match=trip.eta.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        if(!match) return Number.MAX_SAFE_INTEGER;
        const hour=Number(match[1])%12+(match[3].toUpperCase()==="PM"?12:0);
        return hour*60+Number(match[2]);
      }
      return trip[sortKey].toLowerCase();
    };
    const left=sortableValue(a);
    const right=sortableValue(b);
    return (typeof left==="number"&&typeof right==="number"?left-right:String(left).localeCompare(String(right)))*(sortAsc?1:-1);
  });
  const changeSort=(key:typeof sortKey)=>{if(sortKey===key)setSortAsc(value=>!value);else{setSortKey(key);setSortAsc(true);}};
  const exportTrips=()=>downloadCsv("wayfinder-trips.csv",["Trip ID","Vehicle","Route","Driver","Status","ETA","Distance","Fuel or battery level","Date"],rows.map(t=>[t.id,t.vehicle,t.route,t.driver,t.status,t.eta,t.distance,t.fuel,t.serviceDate]));
  const sortableHeader=(label:string,key:typeof sortKey)=><th aria-sort={sortKey===key?(sortAsc?"ascending":"descending"):"none"}><button className="sort-button" onClick={()=>changeSort(key)}>{label}<span aria-hidden="true">{sortKey===key?(sortAsc?"↑":"↓"):"↕"}</span></button></th>;
  return <section className="panel data-panel"><div className="panel-heading"><div><div className="panel-title">Trip management</div><p>Track saved assignments · C++ engine {engineReady===null?"checking":engineReady?"connected":"unavailable"}</p></div><div className="trip-kpis"><span><i/>{inProgressCount} in progress</span><span><i/>{scheduledCount} scheduled</span></div></div><div className="trip-tabs" role="tablist" aria-label="Trip view"><button role="tab" aria-selected={tab==="Current"} className={tab==="Current"?"selected":""} onClick={()=>setTab("Current")}>Current <span>{currentCount}</span></button><button role="tab" aria-selected={tab==="History"} className={tab==="History"?"selected":""} onClick={()=>setTab("History")}>History <span>{completedCount}</span></button></div><TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses","In progress","Scheduled","Completed"]} action={<button className="button-secondary compact" onClick={exportTrips}>Export CSV</button>}/><div className="table-scroll"><table><thead><tr><th>TRIP ID</th>{sortableHeader("VEHICLE","vehicle")}{sortableHeader("ROUTE","route")}{sortableHeader("DRIVER","driver")}{sortableHeader("STATUS","status")}{sortableHeader("ETA","eta")}{sortableHeader("DISTANCE","distance")}<th>FUEL</th>{canManage&&<th>OPERATOR</th>}</tr></thead><tbody>{rows.map(t=><tr key={t.id}><td><strong>{t.id}</strong></td><td>{t.vehicle}</td><td><span className="route-text">{t.route}</span></td><td>{t.driver}</td><td><Badge tone={StatusTone(t.status)}>{t.status}</Badge></td><td>{t.eta}</td><td>{t.distance}</td><td><div className="fuel-cell"><span className={`fuel-track ${parseInt(t.fuel)<25?"fuel-low":""}`}><i style={{width:t.fuel}}/></span>{t.fuel}</div></td>{canManage&&<td>{t.status==="Scheduled"?<button className="button-secondary compact" onClick={()=>void onLifecycle(t.id,"start")}>Start</button>:t.status==="In progress"?<button className="button-secondary compact" onClick={()=>void onLifecycle(t.id,"complete")}>Complete</button>:"—"}</td>}</tr>)}</tbody></table>{!rows.length&&<div className="empty-state"><strong>{trips.length?"No trips match these filters":"No trip records yet"}</strong><p>{trips.length?"Try changing the search, status or trip tab.":"Add a trip to start tracking a scheduled delivery."}</p>{trips.length>0&&<button className="button-secondary" onClick={()=>{setQuery("");setFilter("All statuses");setTab("Current")}}>Clear search and filters</button>}</div>}</div><div className="table-pagination"><span>Showing <strong>{rows.length}</strong> trips</span><div><button disabled aria-label="Previous page">← Previous</button><button disabled aria-label="Next page">Next →</button></div></div></section>;
}

function LoginScreen({ dark, error, busy, onSubmit }: { dark: boolean; error: string; busy: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <main className={`app-frame auth-frame ${dark ? "theme-dark" : ""}`}>
    <section className="auth-screen">
      <div className="auth-card">
        <a className="auth-brand" href="#wayfinder" aria-label="Wayfinder"><span className="brand-mark"><Icon name="route" size={20}/></span><span>wayfinder<span className="brand-period">.</span></span></a>
        <span className="eyebrow"><span className="eyebrow-line"/>FLEET INTELLIGENCE</span>
        <h1>Sign in to Wayfinder</h1>
        <p>Use your fleet workspace account to continue.</p>
        <form className="auth-form" onSubmit={onSubmit}>
          <label>Username<input name="username" autoComplete="username" required autoFocus/></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="button-primary" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <small>Access and navigation are based on your backend account role.</small>
      </div>
    </section>
  </main>;
}

function RBACPanel({ user, notify }: { user: AuthUser; notify: (message: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  async function submitStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setCreating(true);
    setError("");
    setFeedback("");
    try {
      const result = await createStaffAccount({
        username: String(data.get("username") ?? "").trim(),
        email: String(data.get("email") ?? "").trim(),
        password: String(data.get("password") ?? ""),
        role: String(data.get("role") ?? "HR") as Exclude<UserRole, "ADMIN">,
      });
      setFeedback(`${result.user.username} was created as ${result.user.role}.`);
      form.reset();
      notify("Staff account created.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the staff account.");
    } finally {
      setCreating(false);
    }
  }
  const permissionRows: [string, UserRole[]][] = [
    ["Read dashboard, vehicles, drivers and trips", ["ADMIN", "MANAGER", "ACCOUNTANT", "HR"]],
    ["Manage vehicle records", ["ADMIN", "MANAGER", "HR"]],
    ["Manage driver records", ["ADMIN", "MANAGER", "HR"]],
    ["Assign trips through the fleet engine", ["ADMIN", "MANAGER", "HR"]],
    ["Manage costing records", ["ADMIN", "MANAGER", "ACCOUNTANT"]],
    ["Create staff accounts", ["ADMIN"]],
  ];
  return <div className="rbac-layout">
    <section className="panel data-panel users-panel">
      <div className="panel-heading"><div><div className="panel-title">Signed-in account</div><p>Identity and role returned by the backend at login.</p></div></div>
      <div className="current-user-row"><Avatar initials={user.username.split(/[\s._-]+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "U"}/><div><strong>{user.username}</strong><small>{user.email}</small></div><Badge tone={StatusTone(user.role)}>{user.role}</Badge></div>
      <div className="rbac-note"><Icon name="shield" size={16}/><span>{roleDescriptions[user.role]} The same JWT bearer token is sent with protected API requests.</span></div>
      <p className="rbac-footnote">The current backend provides staff creation, but no staff-list or existing-role update endpoint. This panel therefore shows the signed-in account and does not invent editable member records.</p>
    </section>
    <section className="panel role-panel">
      <div className="panel-heading"><div><div className="panel-title">Create staff account</div><p>Admin-only form using the existing backend endpoint.</p></div></div>
      <form className="staff-create-form" onSubmit={submitStaff}>
        <label>Username<input name="username" minLength={1} maxLength={50} required autoComplete="off"/></label>
        <label>Email<input name="email" type="email" maxLength={255} required autoComplete="off"/></label>
        <label>Temporary password<input name="password" type="password" required autoComplete="new-password"/></label>
        <label>Role<select name="role" defaultValue="HR"><option value="MANAGER">Manager</option><option value="ACCOUNTANT">Accountant</option><option value="HR">HR</option></select></label>
        <button className="button-primary compact" type="submit" disabled={creating}>{creating ? "Creating…" : "Create staff account"}</button>
        {feedback && <p className="staff-feedback" role="status">{feedback}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
      </form>
    </section>
    <section className="panel role-panel rbac-role-matrix">
      <div className="panel-heading"><div><div className="panel-title">Backend permission map</div><p>Role checks enforced by the existing API endpoints.</p></div></div>
      <div className="permission-list">{permissionRows.map(([label, roles]) => <div key={label}><span>{label}</span><strong className="permission-roles">{roles.join(" · ")}</strong></div>)}</div>
      <div className="rbac-role-cards">{(["ADMIN", "MANAGER", "ACCOUNTANT", "HR"] as UserRole[]).map(role => <article key={role} className={role === user.role ? "current-role" : ""}><Badge tone={StatusTone(role)}>{role}</Badge><p>{roleDescriptions[role]}</p></article>)}</div>
    </section>
  </div>;
}
