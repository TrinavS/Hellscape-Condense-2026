"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { clearAuthSession, getAuthSession, getDispatchRequests, getDrivers, getEngineStatus, getFleetPerformance, getTrips, getVehicles, signIn, type AuthSession, type BackendDriver, type BackendTrip, type BackendVehicle, type DispatchRequest, type FleetPerformance, type UserRole } from "../fleetApi";
import { initialDrivers, initialTrips, initialVehicles, roleSections } from "../lib/constants";
import type { Driver, Section, Trip, Vehicle } from "../lib/types";
import { toDriver, toTrip, toVehicle } from "../lib/utils";

type BackendStatus = "connecting" | "connected" | "partial" | "offline";

type FleetContextValue = {
  // auth
  authReady: boolean;
  authSession: AuthSession | null;
  role: UserRole | null;
  allowedSections: Section[];
  login: (username: string, password: string) => Promise<void>;
  signOut: () => void;
  // theme
  dark: boolean;
  setDark: (value: boolean) => void;
  themeReady: boolean;
  // data
  vehicles: Vehicle[];
  drivers: Driver[];
  trips: Trip[];
  backendVehicles: BackendVehicle[];
  backendDrivers: BackendDriver[];
  backendTrips: BackendTrip[];
  dispatchRequests: DispatchRequest[];
  setVehicles: React.Dispatch<React.SetStateAction<Vehicle[]>>;
  setDrivers: React.Dispatch<React.SetStateAction<Driver[]>>;
  setTrips: React.Dispatch<React.SetStateAction<Trip[]>>;
  setBackendVehicles: React.Dispatch<React.SetStateAction<BackendVehicle[]>>;
  setBackendDrivers: React.Dispatch<React.SetStateAction<BackendDriver[]>>;
  setBackendTrips: React.Dispatch<React.SetStateAction<BackendTrip[]>>;
  setDispatchRequests: React.Dispatch<React.SetStateAction<DispatchRequest[]>>;
  backendStatus: BackendStatus;
  engineReady: boolean | null;
  setEngineReady: React.Dispatch<React.SetStateAction<boolean | null>>;
  overviewPerformance: FleetPerformance | null;
  refreshAll: () => Promise<void>;
  refreshRequests: () => Promise<void>;
  // ui
  toast: string;
  notify: (message: string) => void;
  // permissions
  canManageVehicles: boolean;
  canManageDrivers: boolean;
  canManageTrips: boolean;
  canEditCosting: boolean;
  // nav
  navigateTo: (section: Section) => void;
};

const FleetContext = createContext<FleetContextValue | null>(null);

const sectionToPath: Record<Section, string> = {
  Overview: "/",
  "Live map": "/live-map",
  Vehicles: "/vehicles",
  Drivers: "/drivers",
  Trips: "/trips",
  Maintenance: "/maintenance",
  Costing: "/costing",
  RBAC: "/rbac",
};

export function pathToSection(pathname: string): Section {
  const entry = Object.entries(sectionToPath).find(([, path]) => path === pathname);
  return (entry?.[0] as Section) ?? "Overview";
}

export function FleetProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [drivers, setDrivers] = useState(initialDrivers);
  const [trips, setTrips] = useState(initialTrips);
  const [backendVehicles, setBackendVehicles] = useState<BackendVehicle[]>([]);
  const [backendDrivers, setBackendDrivers] = useState<BackendDriver[]>([]);
  const [backendTrips, setBackendTrips] = useState<BackendTrip[]>([]);
  const [dispatchRequests, setDispatchRequests] = useState<DispatchRequest[]>([]);
  const [dark, setDarkState] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [toast, setToast] = useState("");
  const [backendStatus, setBackendStatus] = useState<BackendStatus>("connecting");
  const [engineReady, setEngineReady] = useState<boolean | null>(null);
  const [overviewPerformance, setOverviewPerformance] = useState<FleetPerformance | null>(null);

  const role = authSession?.user.role ?? null;
  const allowedSections = role ? roleSections[role] : [];
  const canManageVehicles = role === "ADMIN" || role === "MANAGER";
  const canManageDrivers = role === "ADMIN" || role === "MANAGER" || role === "HR";
  const canManageTrips = role === "ADMIN" || role === "MANAGER";
  const canEditCosting = role === "ADMIN" || role === "MANAGER" || role === "ACCOUNTANT";

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2800);
  }, []);

  const setDark = useCallback((value: boolean) => {
    setDarkState(value);
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("wayfinder-theme-v2");
    setDarkState(saved ? saved === "dark" : true);
    setThemeReady(true);
  }, []);

  useEffect(() => {
    setAuthSession(getAuthSession());
    setAuthReady(true);
    const onAuthExpired = () => {
      setAuthSession(null);
      setBackendStatus("offline");
      setBackendVehicles([]);
      setBackendDrivers([]);
      setBackendTrips([]);
      setDispatchRequests([]);
      notify("Your session expired. Sign in again.");
      router.push("/");
    };
    window.addEventListener("wayfinder:auth-expired", onAuthExpired);
    return () => window.removeEventListener("wayfinder:auth-expired", onAuthExpired);
  }, [notify, router]);

  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.classList.toggle("dark", dark);
    window.localStorage.setItem("wayfinder-theme-v2", dark ? "dark" : "light");
  }, [dark, themeReady]);

  const refreshAll = useCallback(async () => {
    if (!authSession) return;
    setBackendStatus("connecting");
    const [vehicleResult, driverResult, tripResult, engineResult, performanceResult, dispatchResult] = await Promise.allSettled([
      getVehicles(), getDrivers(), getTrips(), getEngineStatus(), getFleetPerformance("utilisation", 7), getDispatchRequests(),
    ] as const);
    const loadedVehicles = vehicleResult.status === "fulfilled" ? vehicleResult.value.map(toVehicle) : initialVehicles;
    const loadedDrivers = driverResult.status === "fulfilled" ? driverResult.value.map(toDriver) : initialDrivers;
    if (vehicleResult.status === "fulfilled") { setVehicles(loadedVehicles); setBackendVehicles(vehicleResult.value); } else setBackendVehicles([]);
    if (driverResult.status === "fulfilled") { setDrivers(loadedDrivers); setBackendDrivers(driverResult.value); } else setBackendDrivers([]);
    if (tripResult.status === "fulfilled") { setTrips(tripResult.value.map(trip => toTrip(trip, loadedVehicles, loadedDrivers))); setBackendTrips(tripResult.value); } else setBackendTrips([]);
    if (dispatchResult.status === "fulfilled") setDispatchRequests(dispatchResult.value);
    const availableResources = [vehicleResult, driverResult, tripResult].filter(r => r.status === "fulfilled").length;
    setBackendStatus(availableResources === 3 ? "connected" : availableResources === 0 ? "offline" : "partial");
    setEngineReady(engineResult.status === "fulfilled");
    if (performanceResult.status === "fulfilled") setOverviewPerformance(performanceResult.value);
  }, [authSession]);

  const refreshRequests = useCallback(async () => {
    if (!authSession) return;
    try { setDispatchRequests(await getDispatchRequests()); } catch { /* ignore */ }
  }, [authSession]);

  useEffect(() => {
    if (!authReady || !authSession) return;
    void refreshAll();
  }, [authReady, authSession?.accessToken, refreshAll]);

  // Refresh on certain pages periodically
  useEffect(() => {
    if (!authSession) return;
    const refreshPages = ["/", "/live-map", "/trips", "/maintenance"];
    if (!refreshPages.includes(pathname)) return;
    const interval = window.setInterval(async () => {
      const [vehicleResult, driverResult, tripResult, dispatchResult] = await Promise.allSettled([getVehicles(), getDrivers(), getTrips(), getDispatchRequests()] as const);
      if (vehicleResult.status === "fulfilled") { setBackendVehicles(vehicleResult.value); setVehicles(vehicleResult.value.map(toVehicle)); }
      if (driverResult.status === "fulfilled") { setBackendDrivers(driverResult.value); setDrivers(driverResult.value.map(toDriver)); }
      if (tripResult.status === "fulfilled") {
        setBackendTrips(tripResult.value);
        const currentVehicles = vehicleResult.status === "fulfilled" ? vehicleResult.value.map(toVehicle) : vehicles;
        const currentDrivers = driverResult.status === "fulfilled" ? driverResult.value.map(toDriver) : drivers;
        setTrips(tripResult.value.map(trip => toTrip(trip, currentVehicles, currentDrivers)));
      }
      if (dispatchResult.status === "fulfilled") setDispatchRequests(dispatchResult.value);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [authSession?.accessToken, pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (username: string, password: string) => {
    const session = await signIn(username, password);
    setAuthSession(session);
  }, []);

  const signOut = useCallback(() => {
    clearAuthSession();
    setAuthSession(null);
    setBackendStatus("offline");
    setBackendVehicles([]);
    setBackendDrivers([]);
    setBackendTrips([]);
    setDispatchRequests([]);
    router.push("/");
  }, [router]);

  const navigateTo = useCallback((section: Section) => {
    if (!allowedSections.includes(section)) {
      if (role) notify(`${role} accounts do not have access to ${section}.`);
      return;
    }
    router.push(sectionToPath[section]);
  }, [allowedSections, notify, role, router]);

  const value = useMemo<FleetContextValue>(() => ({
    authReady, authSession, role, allowedSections, login, signOut,
    dark, setDark, themeReady,
    vehicles, drivers, trips, backendVehicles, backendDrivers, backendTrips, dispatchRequests,
    setVehicles, setDrivers, setTrips, setBackendVehicles, setBackendDrivers, setBackendTrips, setDispatchRequests,
    backendStatus, engineReady, setEngineReady, overviewPerformance, refreshAll, refreshRequests,
    toast, notify,
    canManageVehicles, canManageDrivers, canManageTrips, canEditCosting,
    navigateTo,
  }), [authReady, authSession, role, allowedSections, login, signOut, dark, setDark, themeReady, vehicles, drivers, trips, backendVehicles, backendDrivers, backendTrips, dispatchRequests, backendStatus, engineReady, overviewPerformance, refreshAll, refreshRequests, toast, notify, canManageVehicles, canManageDrivers, canManageTrips, canEditCosting, navigateTo]);

  return <FleetContext.Provider value={value}>{children}</FleetContext.Provider>;
}

export function useFleet() {
  const ctx = useContext(FleetContext);
  if (!ctx) throw new Error("useFleet must be used within FleetProvider");
  return ctx;
}
