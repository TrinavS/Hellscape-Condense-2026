/*
 * Wayfinder Network Lab — browser UI
 *
 * Canvas renderer, node inspector, route preview and binary downloads.
 * The graph itself is produced by network-core.js, the same module the
 * Node generator uses.
 */

import {
  CITY_COLORS,
  DEFAULT_SEED,
  INTERCITY_CITY_ID,
  NODE_KIND,
  ROAD_CLASS,
  dijkstra,
  encodeBinary,
  generateNetwork,
  graphStats,
  haversineMeters,
  nodeDegree,
  routeBounds,
  validateNetwork,
} from "./network-core.js";

const DEG = Math.PI / 180;
const KIND_LABELS = {
  [NODE_KIND.intersection]: "Intersection",
  [NODE_KIND.gateway]: "Gateway",
  [NODE_KIND.waypoint]: "Highway waypoint",
  [NODE_KIND.depot]: "Depot / landmark",
};

const $ = (id) => document.getElementById(id);

const canvas = $("map");
const ctx = canvas.getContext("2d");
const shell = $("map-shell");
const tileLayer = $("map-tiles");
const BACKEND_MAP_MODE = new URLSearchParams(window.location.search).get("mode") === "backend";
const EXPECTED_PARENT_ORIGIN = (() => {
  try {
    return document.referrer ? new URL(document.referrer).origin : null;
  } catch {
    return null;
  }
})();

const LIVE_ROUTE_PLANS = [
  { id: "mumbai-thane", name: "Mumbai → Thane", cityId: 0, start: { lat: 19.076, lng: 72.8777 }, end: { lat: 19.2183, lng: 72.9781 } },
  { id: "navi-panvel", name: "Navi Mumbai → Panvel", cityId: 0, start: { lat: 19.033, lng: 73.0297 }, end: { lat: 18.9894, lng: 73.1175 } },
  { id: "mumbai-pune", name: "Mumbai → Pune", cityId: 0, start: { lat: 19.076, lng: 72.8777 }, end: { lat: 18.5204, lng: 73.8567 } },
  { id: "pune-lonavala", name: "Pune → Lonavala", cityId: 1, start: { lat: 18.5204, lng: 73.8567 }, end: { lat: 18.7481, lng: 73.4072 } },
  { id: "pune-nashik", name: "Pune → Nashik", cityId: 1, start: { lat: 18.5204, lng: 73.8567 }, end: { lat: 19.9975, lng: 73.7898 } },
  { id: "nashik-sinnar", name: "Nashik → Sinnar", cityId: 2, start: { lat: 19.9975, lng: 73.7898 }, end: { lat: 19.8454, lng: 73.9987 } },
];

const INITIAL_ROUTE_PROGRESS = [0, 0, 0.25, 0.5, 0.75];

const tileImages = new Map();
let mapHasLoadedTile = false;
let lastTileSignature = "";

const state = {
  graph: null,
  validation: null,
  seed: DEFAULT_SEED,
  binBytes: null,
  jsonBytes: null,
  cityFilter: "all",
  layers: {
    local: false,
    arterial: false,
    highway: false,
    nodes: false,
    labels: false,
    trucks: true,
    liveRoutes: true,
    network: false,
  },
  selectedNodeId: null,
  hoverNodeId: null,
  startId: null,
  endId: null,
  path: null,
  pathMode: "distance",
  activeRouteId: null,
  view: { centerLat: 19.1, centerLng: 73.3, zoom: 5.2 },
  size: { width: 0, height: 0, dpr: 1 },
  dragging: null,
  fitted: false,
  liveRoutes: [],
  trucks: [],
  backendControlled: false,
  backendDataReceived: false,
  selectedTruckId: null,
  routesLoading: false,
  simulationRunning: true,
  simulationSpeed: 1,
  simulationSeconds: 8 * 60 * 60,
  distanceTravelledM: 0,
  lastFrameAt: 0,
  lastPanelRefreshAt: 0,
  simulationConfig: null,
  telemetryDirty: false,
  telemetryInFlight: false,
  lastTelemetryAttemptAt: 0,
  telemetryError: null,
};

let renderQueued = false;
let statusTimer = 0;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function cityName(id) {
  if (id === INTERCITY_CITY_ID) return "Intercity";
  return state.graph?.cities.find((city) => city.id === id)?.name || "Unknown";
}

function cityColor(id) {
  return id === INTERCITY_CITY_ID ? "#94a3b8" : CITY_COLORS[id] || "#94a3b8";
}

function cityCode(id) {
  if (id === INTERCITY_CITY_ID) return "INT";
  return state.graph?.cities.find((city) => city.id === id)?.code || "—";
}

function formatKm(km) {
  if (km >= 1000) return `${(km / 1000).toFixed(2)}k km`;
  if (km >= 100) return `${Math.round(km)} km`;
  if (km >= 10) return `${km.toFixed(1)} km`;
  return `${km.toFixed(2)} km`;
}

function formatDuration(seconds) {
  const minutes = seconds / 60;
  if (minutes >= 90) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${Math.round(minutes - hours * 60)}m`;
  }
  return `${Math.max(1, Math.round(minutes))} min`;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function validBackendPoint(value) {
  if (!value || typeof value !== "object") return null;
  if (value.lat == null || (value.lon ?? value.lng) == null) return null;
  const lat = Number(value.lat);
  const lng = Number(value.lon ?? value.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function truckStatusLabel(truck) {
  if (truck.status === "MOVING") return "On trip";
  if (truck.status === "ARRIVED") return "At destination";
  if (truck.status === "STOPPED") return "Stopped";
  if (truck.status === "SCHEDULED") return "Scheduled";
  if (truck.status === "MAINTENANCE") return "Maintenance";
  if (truck.status === "DELAYED") return "Stopped";
  return "Available";
}

function truckStatusClass(truck) {
  if (["DELAYED", "ARRIVED", "STOPPED"].includes(truck.status)) return "delayed";
  if (truck.status === "SCHEDULED" || truck.status === "MAINTENANCE") return "scheduled";
  if (truck.status === "AVAILABLE") return "available";
  return "moving";
}

function pathMetrics(coordinates) {
  const points = coordinates.filter((point) => Array.isArray(point) && point.length >= 2)
    .map(([lng, lat]) => [Number(lng), Number(lat)])
    .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));
  const cumulative = [0];
  for (let index = 1; index < points.length; index++) {
    const [previousLng, previousLat] = points[index - 1];
    const [lng, lat] = points[index];
    cumulative.push(cumulative[index - 1] + haversineMeters(previousLat, previousLng, lat, lng));
  }
  return { coordinates: points, cumulative, distanceM: cumulative.at(-1) || 0 };
}

function nearestGraphNode(point, cityId = null) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const node of state.graph.nodes) {
    if (cityId != null && node.cityId !== cityId && node.cityId !== INTERCITY_CITY_ID) continue;
    const distance = haversineMeters(point.lat, point.lng, node.lat, node.lng);
    if (distance < nearestDistance) {
      nearest = node;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function fallbackRoute(plan) {
  const start = nearestGraphNode(plan.start, plan.cityId);
  const end = nearestGraphNode(plan.end, plan.cityId);
  if (!start || !end) return null;
  const result = dijkstra(state.graph, start.id, end.id, "time");
  if (!result) return null;
  return {
    ...plan,
    source: "Synthetic graph fallback",
    distance_m: result.distanceM,
    duration_s: result.timeS,
    coordinates: result.nodeIds.map((id) => [state.graph.nodes[id].lng, state.graph.nodes[id].lat]),
  };
}

async function fetchLiveRoute(plan) {
  const query = new URLSearchParams({
    start_lat: String(plan.start.lat),
    start_lng: String(plan.start.lng),
    end_lat: String(plan.end.lat),
    end_lng: String(plan.end.lng),
  });
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`/api/routing/live-route?${query}`, { signal: controller.signal });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `Route request failed (${response.status}).`);
    if (!Array.isArray(payload.coordinates) || payload.coordinates.length < 2) {
      throw new Error("The routing service returned no road geometry.");
    }
    return { ...plan, ...payload };
  } finally {
    window.clearTimeout(timeout);
  }
}

function createFleet(routes, config) {
  const byId = new Map(routes.map((route) => [route.id, route]));
  const route = byId.get(config?.route_id);
  if (!route?.coordinates?.length) return [];
  const metrics = pathMetrics(route.coordinates);
  if (metrics.distanceM < 100) return [];
  const configuredIds = Array.isArray(config?.vehicle_ids) ? config.vehicle_ids : [];
  return INITIAL_ROUTE_PROGRESS.map((progress, index) => {
    const id = configuredIds[index] || `LOCAL-VEHICLE-${String(index + 1).padStart(2, "0")}`;
    return {
      id,
      label: configuredIds[index] || `Simulation vehicle ${index + 1}`,
      vehicleId: configuredIds[index] || null,
      routeId: route.id,
      routeName: route.name,
      homeCityId: route.cityId,
      coordinates: metrics.coordinates,
      cumulative: metrics.cumulative,
      distanceM: metrics.distanceM,
      progressM: metrics.distanceM * progress,
      speedKph: Math.max(1, (config?.speed_kph || 42) + (index - 2) * 2),
      driver: "Simulation",
      loadTons: 0,
      fuelPercent: 100,
      distanceDrivenM: 0,
      status: "MOVING",
    };
  });
}

async function publishTelemetrySnapshot(force = false) {
  const config = state.simulationConfig;
  if (!config?.publish_enabled || BACKEND_MAP_MODE || !state.trucks.length || state.telemetryInFlight) return;
  const now = Date.now();
  const intervalMs = Math.max(250, Number(config.publish_interval_seconds) * 1000);
  if (!force && (!state.telemetryDirty || now - state.lastTelemetryAttemptAt < intervalMs)) return;

  state.lastTelemetryAttemptAt = now;
  state.telemetryDirty = false;
  state.telemetryInFlight = true;
  const events = state.trucks.map((truck) => {
    const position = truckPosition(truck);
    const moving = state.simulationRunning && truck.status !== "ARRIVED";
    const event = {
      schema_version: 1,
      event_type: "vehicle.telemetry",
      vehicle_id: truck.vehicleId,
      location: { lat: position.lat, lon: position.lng },
      status: "ON_TRIP",
      moving,
      speed_kph: moving ? Number((truck.speedKph * state.simulationSpeed).toFixed(2)) : 0,
    };
    if (typeof truck.fuelPercent === "number" && Number.isFinite(truck.fuelPercent)) {
      event.energy_percentage = Math.max(0, Math.min(100, truck.fuelPercent));
    }
    if (typeof truck.driverId === "string" && truck.driverId.trim()) {
      event.driver_id = truck.driverId;
    }
    return event;
  });

  try {
    const response = await fetch("/api/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Telemetry publish failed (${response.status}).`);
    state.telemetryError = null;
    $("fleet-live-status").textContent = "KAFKA LIVE";
    $("fleet-live-status").className = "badge badge-live";
  } catch (error) {
    state.telemetryDirty = true;
    const message = error instanceof Error ? error.message : "Unknown Kafka publish error.";
    if (message !== state.telemetryError) showStatus(`Kafka publish failed: ${message}`, "error");
    state.telemetryError = message;
    $("fleet-live-status").textContent = "KAFKA ERROR";
    $("fleet-live-status").className = "badge badge-synthetic";
  } finally {
    state.telemetryInFlight = false;
  }
}

function applyBackendFleet(payload) {
  const vehicles = Array.isArray(payload?.vehicles) ? payload.vehicles.filter((vehicle) => vehicle && vehicle.vehicle_id) : [];
  const drivers = Array.isArray(payload?.drivers) ? payload.drivers : [];
  const trips = Array.isArray(payload?.trips) ? payload.trips : [];
  const driverNames = new Map(drivers.map((driver) => [String(driver.driver_id), String(driver.name || "")]));
  const tripsByVehicle = new Map();
  for (const trip of trips) {
    if (!["DRAFT", "ONGOING"].includes(String(trip.status || "").toUpperCase())) continue;
    const vehicleId = String(trip.vehicle_id || "");
    if (!vehicleId) continue;
    const assignedTrips = tripsByVehicle.get(vehicleId) || [];
    assignedTrips.push(trip);
    tripsByVehicle.set(vehicleId, assignedTrips);
  }

  const routesByVehicleId = new Map();
  const liveRoutes = Array.from(tripsByVehicle.entries()).flatMap(([vehicleId, vehicleTrips]) => {
    const vehicle = vehicles.find((item) => String(item.vehicle_id) === vehicleId);
    if (!vehicle) return [];
    const preferredTrip = vehicleTrips.slice().sort((a, b) => {
      const aActive = String(a.status).toUpperCase() === "ONGOING" ? 0 : 1;
      const bActive = String(b.status).toUpperCase() === "ONGOING" ? 0 : 1;
      return aActive - bActive;
    })[0];
    const tripWithRoadGeometry = vehicleTrips.find((trip) => Array.isArray(trip.geometry) && trip.geometry.length > 1);
    const sequencedStops = vehicleTrips.flatMap((trip) => Array.isArray(trip.stops)
      ? trip.stops.map((stop) => ({ point: validBackendPoint(stop), cumulativeKm: Number(stop.cumulative_km) }))
          .filter((stop) => stop.point && Number.isFinite(stop.cumulativeKm))
      : []).sort((a, b) => a.cumulativeKm - b.cumulativeKm);
    const registeredPosition = validBackendPoint(vehicle.location);
    const fallbackStops = vehicleTrips.slice().reverse().flatMap((trip) => [
      validBackendPoint(trip.pickup),
      validBackendPoint(trip.drop),
    ].filter(Boolean));
    const orderedPoints = [
      ...(registeredPosition ? [registeredPosition] : []),
      ...(sequencedStops.length ? sequencedStops.map((stop) => stop.point) : fallbackStops),
    ];
    const routePoints = orderedPoints.filter((point, index) => index === 0
      || Math.abs(point.lat - orderedPoints[index - 1].lat) > 0.000001
      || Math.abs(point.lng - orderedPoints[index - 1].lng) > 0.000001);
    if (routePoints.length < 2) return [];
    const stopMetrics = pathMetrics(routePoints.map((point) => [point.lng, point.lat]));
    const metrics = tripWithRoadGeometry ? pathMetrics(tripWithRoadGeometry.geometry) : stopMetrics;
    const start = routePoints[0];
    const end = routePoints[routePoints.length - 1];
    const status = vehicleTrips.some((trip) => String(trip.status).toUpperCase() === "ONGOING") ? "ONGOING" : "DRAFT";
    const driverId = preferredTrip?.driver_id ? String(preferredTrip.driver_id) : null;
    const totalKm = Math.max(0, ...vehicleTrips.map((trip) => Number(trip.route_total_km) || 0));
    const loadTons = vehicleTrips.reduce((sum, trip) => sum + (Number(trip.weight) || 0) / 1000, 0);
    const firstStop = sequencedStops[0]?.point;
    const lastStop = sequencedStops.at(-1)?.point;
    const labelFor = (point) => {
      if (!point) return "Location unavailable";
      const match = vehicleTrips.flatMap((trip) => [trip.pickup, trip.drop]).find((candidate) => candidate
        && Math.abs(Number(candidate.lat) - point.lat) < 0.00001
        && Math.abs(Number(candidate.lon) - point.lng) < 0.00001 && candidate.label);
      return match?.label || point.lat.toFixed(3) + ", " + point.lng.toFixed(3);
    };
    const name = String(vehicle.vehicle_model || vehicleId) + ": " + labelFor(firstStop || start) + " → " + labelFor(lastStop || end);
    const route = {
      id: vehicleId,
      name,
      cityId: nearestGraphNode(start)?.cityId ?? INTERCITY_CITY_ID,
      source: tripWithRoadGeometry?.route_source || "Backend planned stops",
      coordinates: metrics.coordinates,
      distance_m: tripWithRoadGeometry && tripWithRoadGeometry.route_total_km > 0 ? tripWithRoadGeometry.route_total_km * 1000 : (totalKm > 0 ? totalKm * 1000 : metrics.distanceM),
      duration_s: Number(tripWithRoadGeometry?.route_duration_s) || 0,
      eta_at: tripWithRoadGeometry?.eta_at || null,
      tripStatus: status,
      vehicleId,
      tripIds: vehicleTrips.map((trip) => String(trip.trip_id)),
      driverId,
      driverName: driverId ? driverNames.get(driverId) || driverId : "Not assigned",
      loadTons,
    };
    routesByVehicleId.set(vehicleId, route);
    return [route];
  });

  const trucks = vehicles.map((vehicle) => {
    const id = String(vehicle.vehicle_id || "");
    const route = routesByVehicleId.get(id) || null;
    const registeredPosition = validBackendPoint(vehicle.location);
    const routePosition = route?.coordinates?.length
      ? { lat: route.coordinates[0][1], lng: route.coordinates[0][0] }
      : null;
    const backendPosition = registeredPosition || routePosition;
    const coordinates = route?.coordinates?.length
      ? route.coordinates
      : backendPosition ? [[backendPosition.lng, backendPosition.lat], [backendPosition.lng, backendPosition.lat]] : [];
    const metrics = pathMetrics(coordinates);
    const vehicleStatus = String(vehicle.status || "").toUpperCase();
    const telemetryStopped = vehicle.telemetry?.moving === false;
    const status = route?.tripStatus === "ONGOING"
      ? (telemetryStopped ? "STOPPED" : "MOVING")
      : route?.tripStatus === "DRAFT"
        ? "SCHEDULED"
        : vehicleStatus === "MAINTENANCE"
          ? "MAINTENANCE"
          : vehicleStatus === "ON_DELIVERY" || vehicleStatus === "ON_TRIP"
            ? (telemetryStopped ? "STOPPED" : "MOVING")
            : "AVAILABLE";
    const nearbyNode = backendPosition ? nearestGraphNode(backendPosition) : null;
    return {
      id,
      label: String(vehicle.vehicle_model || id),
      vehicleId: id,
      routeId: route?.id || null,
      routeName: route?.name || "No assigned trip",
      homeCityId: nearbyNode?.cityId ?? INTERCITY_CITY_ID,
      coordinates: metrics.coordinates,
      cumulative: metrics.cumulative,
      distanceM: route?.distance_m || metrics.distanceM,
      progressM: 0,
      speedKph: null,
      driver: route?.driverName || "Not assigned",
      loadTons: route?.loadTons || 0,
      fuelPercent: null,
      distanceDrivenM: 0,
      cycle: 0,
      direction: false,
      delayedRemaining: 0,
      status,
      backendControlled: true,
      backendPosition,
      tripStatus: route?.tripStatus || null,
      etaAt: route?.eta_at || null,
      moving: vehicle.telemetry?.moving ?? null,
      liveSpeedKph: typeof vehicle.telemetry?.speed_kph === "number" && Number.isFinite(vehicle.telemetry.speed_kph) ? vehicle.telemetry.speed_kph : null,
      telemetryUpdatedAt: vehicle.telemetry?.updated_at || null,
    };
  });
  const firstSnapshot = !state.backendDataReceived;
  state.backendDataReceived = true;
  state.backendControlled = true;
  state.routesLoading = false;
  state.simulationRunning = false;
  state.distanceTravelledM = 0;
  state.liveRoutes = liveRoutes;
  state.trucks = trucks;
  if (!state.trucks.some((truck) => truck.id === state.selectedTruckId)) {
    state.selectedTruckId = state.trucks[0]?.id ?? null;
  }
  $("fleet-live-status").textContent = "BACKEND FEED";
  $("fleet-live-status").className = "badge badge-live";
  $("fleet-subtitle").textContent = vehicles.length + " backend vehicles · " + liveRoutes.length + " saved vehicle routes";
  $("map-hint").textContent = "Markers show saved backend locations; route lines follow the combined planned stops for each vehicle.";
  $("simulation-clock").textContent = "BACKEND";
  refreshFleetPanel();
  if (firstSnapshot) {
    const points = [
      ...liveRoutes.flatMap((route) => route.coordinates.map(([lng, lat]) => ({ lat, lng }))),
      ...trucks.map((truck) => truck.backendPosition).filter(Boolean),
    ];
    if (points.length) fitBounds(boundsForNodes(points), 0.12);
  }
  requestRender();
}
function receiveBackendFleet(event) {
  if (!BACKEND_MAP_MODE || event.source !== window.parent || !EXPECTED_PARENT_ORIGIN || event.origin !== EXPECTED_PARENT_ORIGIN) return;
  if (event.data?.type !== "WAYFINDER_BACKEND_FLEET") return;
  applyBackendFleet(event.data.payload);
}

async function loadLiveFleet() {
  if (state.routesLoading) return;
  state.routesLoading = true;
  state.liveRoutes = [];
  state.trucks = [];
  setMapStatus("LOADING MAP", "live");
  $("fleet-live-status").textContent = "ROUTING";
  $("fleet-subtitle").textContent = "Loading the configured source-to-destination route";
  try {
    const configResponse = await fetch("/api/simulation/config");
    const config = await configResponse.json();
    if (!configResponse.ok) throw new Error(config.error || `Simulation config failed (${configResponse.status}).`);
    state.simulationConfig = config;
    const plan = LIVE_ROUTE_PLANS.find((item) => item.id === config.route_id);
    if (!plan) throw new Error(`Unknown SIMULATION_ROUTE_ID: ${config.route_id}`);

    $("fleet-subtitle").textContent = `Mapping route: ${plan.name}`;
    let route;
    try {
      route = await fetchLiveRoute(plan);
    } catch (error) {
      console.warn(`Could not fetch live route ${plan.id}:`, error);
      route = fallbackRoute(plan);
    }
    if (!route) throw new Error(`No route is available for ${plan.name}.`);

    state.liveRoutes = [route];
    state.trucks = createFleet(state.liveRoutes, config);
    if (state.trucks.length !== 5) throw new Error("The configured route did not produce five vehicle paths.");
    state.routesLoading = false;
    state.selectedTruckId = state.trucks[0]?.id ?? null;
    const hasLiveRoute = route.source === "OpenStreetMap / OSRM";
    $("fleet-live-status").textContent = config.publish_enabled ? "KAFKA PRODUCER" : "LOCAL ONLY";
    $("fleet-live-status").className = `badge ${config.publish_enabled ? "badge-live" : "badge-synthetic"}`;
    $("fleet-subtitle").textContent = `5 vehicles · ${plan.name} · ${hasLiveRoute ? "OSRM road route" : "local graph route"}`;
    if (state.liveRoutes.length) fitBounds(boundsForFilter(), 0.12);
    refreshFleetPanel();
    requestRender();
    state.telemetryDirty = true;
    void publishTelemetrySnapshot(true);
    if (!config.publish_enabled) {
      showStatus(`Local simulation only. ${config.publish_message || "Kafka is not configured."}`, "info");
    } else if (!hasLiveRoute) {
      showStatus("OSRM was unavailable; vehicles are following the fixed local graph route.", "info");
    } else {
      showStatus("Five vehicles loaded on the fixed road route; Kafka publishing is enabled.", "success");
    }
  } catch (error) {
    state.routesLoading = false;
    $("fleet-live-status").textContent = "SIMULATION ERROR";
    $("fleet-live-status").className = "badge badge-synthetic";
    $("fleet-subtitle").textContent = error instanceof Error ? error.message : "Simulation setup failed.";
    showStatus($("fleet-subtitle").textContent, "error");
    refreshFleetPanel();
    requestRender();
  }
}

function resetFleet() {
  state.simulationSeconds = 8 * 60 * 60;
  state.distanceTravelledM = 0;
  state.trucks = createFleet(state.liveRoutes, state.simulationConfig);
  state.selectedTruckId = state.trucks[0]?.id ?? null;
  state.telemetryDirty = true;
  refreshFleetPanel();
  requestRender();
  void publishTelemetrySnapshot(true);
  showStatus("Fleet simulation reset to its starting positions.", "success");
}

function truckPosition(truck) {
  if (truck.backendControlled) {
    return truck.backendPosition ? { ...truck.backendPosition, bearing: 0 } : null;
  }
  if (!truck.cumulative?.length || !truck.coordinates?.length) return null;
  const target = clamp(truck.progressM, 0, truck.distanceM);
  let low = 0;
  let high = truck.cumulative.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (truck.cumulative[middle] < target) low = middle + 1;
    else high = middle;
  }
  const nextIndex = Math.max(1, low);
  const startDistance = truck.cumulative[nextIndex - 1];
  const segmentDistance = Math.max(1, truck.cumulative[nextIndex] - startDistance);
  const t = clamp((target - startDistance) / segmentDistance, 0, 1);
  const from = truck.coordinates[nextIndex - 1];
  const to = truck.coordinates[nextIndex];
  return {
    lng: from[0] + (to[0] - from[0]) * t,
    lat: from[1] + (to[1] - from[1]) * t,
    bearing: Math.atan2(-(to[1] - from[1]), to[0] - from[0]),
  };
}

function showStatus(message, tone = "info") {
  const element = $("status");
  element.textContent = message;
  element.className = `status-toast visible ${tone}`;
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    element.classList.remove("visible");
  }, 4400);
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showStatus(message || "Copied to clipboard.", "success");
  } catch {
    showStatus("Clipboard is unavailable in this browser context.", "error");
  }
}

function downloadBytes(filename, bytes, mime) {
  if (!bytes) {
    showStatus("Nothing to download yet.", "error");
    return;
  }
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function renderNow() {
  try {
    render();
  } catch (error) {
    console.error(error);
    showStatus(`Render error: ${error.message}`, "error");
  }
}

function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderNow();
  });
}

window.addEventListener("error", (event) => {
  console.error(event.error || event.message);
  showStatus(`Runtime error: ${event.message}`, "error");
});

window.addEventListener("unhandledrejection", (event) => {
  console.error(event.reason);
  showStatus(`Runtime error: ${event.reason?.message || event.reason}`, "error");
});

/* ------------------------------------------------------------------ */
/* Projection and fitting                                              */
/* ------------------------------------------------------------------ */

function geoToWorld(lat, lng, zoom) {
  const size = 256 * 2 ** zoom;
  const latitude = clamp(lat, -85.0511, 85.0511) * DEG;
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log(Math.tan(Math.PI / 4 + latitude / 2)) / (2 * Math.PI)) * size,
  };
}

function worldToGeo(x, y, zoom) {
  const size = 256 * 2 ** zoom;
  const lng = (x / size) * 360 - 180;
  const mercatorY = Math.PI - (2 * Math.PI * y) / size;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(mercatorY));
  return { lat, lng };
}

function projection() {
  const { width, height } = state.size;
  const { centerLat, centerLng, zoom } = state.view;
  const center = geoToWorld(centerLat, centerLng, zoom);
  const worldSize = 256 * 2 ** zoom;
  const cx = width / 2;
  const cy = height / 2;
  return {
    zoom,
    scale: worldSize / (360 * Math.max(0.05, Math.cos(centerLat * DEG))),
    toScreen(lat, lng) {
      const point = geoToWorld(lat, lng, zoom);
      let deltaX = point.x - center.x;
      if (deltaX > worldSize / 2) deltaX -= worldSize;
      else if (deltaX < -worldSize / 2) deltaX += worldSize;
      return {
        x: cx + deltaX,
        y: cy + point.y - center.y,
      };
    },
    toLatLng(x, y) {
      return worldToGeo(center.x + x - cx, center.y + y - cy, zoom);
    },
  };
}

function boundsForNodes(nodes) {
  if (!nodes.length) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const node of nodes) {
    minLat = Math.min(minLat, node.lat);
    maxLat = Math.max(maxLat, node.lat);
    minLng = Math.min(minLng, node.lng);
    maxLng = Math.max(maxLng, node.lng);
  }
  return { minLat, maxLat, minLng, maxLng };
}

function boundsForFilter() {
  if (!state.graph) return null;
  if (state.liveRoutes.length) {
    const routes = state.cityFilter === "all"
      ? state.liveRoutes
      : state.liveRoutes.filter((route) => route.cityId === state.cityFilter);
    const points = routes.flatMap((route) => route.coordinates.map(([lng, lat]) => ({ lat, lng })));
    if (points.length) return boundsForNodes(points);
  }
  if (state.cityFilter === "all") return boundsForNodes(state.graph.nodes);
  return boundsForNodes(
    state.graph.nodes.filter((node) => node.cityId === state.cityFilter),
  );
}

function fitBounds(bounds, paddingRatio = 0.075) {
  if (!bounds) return;
  const { width, height } = state.size;
  if (width < 2 || height < 2) return;
  const topLeft = geoToWorld(bounds.maxLat, bounds.minLng, 0);
  const bottomRight = geoToWorld(bounds.minLat, bounds.maxLng, 0);
  const dX = Math.max(0.5, Math.abs(bottomRight.x - topLeft.x));
  const dY = Math.max(0.5, Math.abs(bottomRight.y - topLeft.y));
  const padding = Math.max(24, Math.min(width, height) * paddingRatio);
  const zoom = Math.log2(Math.min(
    (width - padding * 2) / dX,
    (height - padding * 2) / dY,
  ));
  const center = worldToGeo(
    (topLeft.x + bottomRight.x) / 2,
    (topLeft.y + bottomRight.y) / 2,
    0,
  );
  state.view.zoom = clamp(zoom, 3, 18);
  state.view.centerLat = center.lat;
  state.view.centerLng = center.lng;
  requestRender();
}

function fitToFilter() {
  fitBounds(boundsForFilter());
}

function enableGraphLayers() {
  state.layers.network = true;
  $("layer-network").checked = true;
  for (const layer of ["local", "arterial", "highway", "nodes", "labels"]) {
    state.layers[layer] = true;
    $(`layer-${layer}`).checked = true;
  }
}

function zoomAt(x, y, factor) {
  const before = projection().toLatLng(x, y);
  state.view.zoom = clamp(state.view.zoom + Math.log2(factor), 3, 18);
  const anchor = geoToWorld(before.lat, before.lng, state.view.zoom);
  const center = worldToGeo(
    anchor.x - (x - state.size.width / 2),
    anchor.y - (y - state.size.height / 2),
    state.view.zoom,
  );
  state.view.centerLat = center.lat;
  state.view.centerLng = center.lng;
  requestRender();
}

function setMapStatus(message, tone = "info") {
  const badge = $("map-status");
  badge.textContent = message;
  badge.className = `badge badge-${tone}`;
}

function updateMapTiles() {
  const { width, height } = state.size;
  if (!width || !height) return;

  const zoom = clamp(state.view.zoom, 3, 18);
  const tileZoom = Math.floor(zoom);
  const tileScale = 2 ** (zoom - tileZoom);
  const center = geoToWorld(state.view.centerLat, state.view.centerLng, tileZoom);
  const leftWorld = center.x - width / (2 * tileScale);
  const topWorld = center.y - height / (2 * tileScale);
  const rightWorld = center.x + width / (2 * tileScale);
  const bottomWorld = center.y + height / (2 * tileScale);
  const minX = Math.floor(leftWorld / 256);
  const maxX = Math.floor(rightWorld / 256);
  const minY = Math.max(0, Math.floor(topWorld / 256));
  const maxY = Math.min(2 ** tileZoom - 1, Math.floor(bottomWorld / 256));
  const signature = `${tileZoom}:${zoom.toFixed(3)}:${center.x.toFixed(1)}:${center.y.toFixed(1)}:${width}x${height}`;
  if (signature === lastTileSignature) return;
  lastTileSignature = signature;

  const visible = new Set();
  for (let rawX = minX; rawX <= maxX; rawX++) {
    const x = ((rawX % (2 ** tileZoom)) + (2 ** tileZoom)) % (2 ** tileZoom);
    for (let y = minY; y <= maxY; y++) {
      const key = `${tileZoom}/${x}/${y}`;
      visible.add(key);
      let image = tileImages.get(key);
      if (!image) {
        image = new Image();
        image.className = "map-tile";
        image.alt = "";
        image.decoding = "async";
        image.draggable = false;
        image.onload = () => {
          mapHasLoadedTile = true;
          setMapStatus("LIVE MAP", "live");
        };
        image.onerror = () => {
          if (!mapHasLoadedTile) setMapStatus("MAP UNAVAILABLE", "error");
        };
        image.src = `https://tile.openstreetmap.org/${key}.png`;
        tileImages.set(key, image);
      }
      const screenX = (rawX * 256 - center.x) * tileScale + width / 2;
      const screenY = (y * 256 - center.y) * tileScale + height / 2;
      image.style.width = `${256 * tileScale}px`;
      image.style.height = `${256 * tileScale}px`;
      image.style.transform = `translate3d(${screenX}px, ${screenY}px, 0)`;
      image.dataset.tileKey = key;
      if (image.parentElement !== tileLayer) tileLayer.appendChild(image);
    }
  }

  for (const image of tileLayer.children) {
    if (!visible.has(image.dataset.tileKey)) image.remove();
  }
  for (const [key, image] of tileImages) {
    if (image.parentElement === tileLayer) image.dataset.tileKey = key;
  }
  if (tileImages.size > 240) {
    for (const [key, image] of tileImages) {
      if (image.parentElement !== tileLayer) tileImages.delete(key);
      if (tileImages.size <= 200) break;
    }
  }
  if (!mapHasLoadedTile) setMapStatus("LOADING MAP", "live");
}

/* ------------------------------------------------------------------ */
/* Canvas sizing                                                       */
/* ------------------------------------------------------------------ */

function resizeCanvas() {
  const rect = shell.getBoundingClientRect();
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  state.size = { width, height, dpr };
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!state.fitted && width > 2 && height > 2) {
    state.fitted = true;
    fitToFilter();
  }
  renderNow();
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */

function render() {
  if (!state.graph) return;
  const { width, height } = state.size;
  updateMapTiles();
  ctx.clearRect(0, 0, width, height);
  const p = projection();
  if (state.layers.network) {
    drawLand(p);
    drawEdges(p);
    drawHighlights(p);
    drawNodes(p);
    drawLabels(p);
    drawScaleBar(p);
  }
  drawSimulationRoutes(p);
  drawTrucks(p);
}

function routeVisible(route) {
  return state.cityFilter === "all" || route.cityId === state.cityFilter;
}

function drawSimulationRoutes(p) {
  if (!state.layers.liveRoutes) return;
  const { width, height } = state.size;
  for (const route of state.liveRoutes) {
    if (!routeVisible(route)) continue;
    const points = route.coordinates.map(([lng, lat]) => p.toScreen(lat, lng));
    if (!points.length) continue;
    const onScreen = points.some((point) => point.x >= -width * 0.4 && point.x <= width * 1.4 && point.y >= -height * 0.4 && point.y <= height * 1.4);
    if (!onScreen) continue;
    const color = cityColor(route.cityId);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash(route.source === "Synthetic graph fallback" ? [3, 6] : route.source === "OpenRouteService" ? [] : [7, 6]);
    ctx.beginPath();
    points.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
    ctx.strokeStyle = "rgba(8, 18, 32, 0.82)";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }
}

function drawTruckMarker(truck, p) {
  const position = truckPosition(truck);
  if (!position) return;
  const screen = p.toScreen(position.lat, position.lng);
  const color = truck.status === "DELAYED" || truck.status === "SCHEDULED" || truck.status === "ARRIVED" || truck.status === "STOPPED"
    ? "#f59e0b"
    : truck.status === "MAINTENANCE" || truck.status === "AVAILABLE"
      ? "#64748b"
      : "#247ba0";
  const selected = truck.id === state.selectedTruckId;
  ctx.save();
  if (selected) {
    const pulse = 15 + Math.sin(state.simulationSeconds * 2.2) * 2;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, pulse, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(45, 212, 191, 0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.translate(screen.x, screen.y);
  ctx.rotate(position.bearing);
  ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
  ctx.shadowBlur = 8;
  ctx.fillStyle = color;
  ctx.strokeStyle = "#f3f6f5";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-10, -6, 20, 12, 3);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(243, 246, 245, 0.95)";
  ctx.beginPath();
  ctx.roundRect(1, -4, 6, 8, 1.5);
  ctx.fill();
  ctx.fillStyle = "#07111e";
  for (const wheelX of [-6, 6]) {
    ctx.fillRect(wheelX - 2, -7, 4, 2);
    ctx.fillRect(wheelX - 2, 5, 4, 2);
  }
  ctx.restore();

  if (selected || p.zoom >= 9.2) {
    const label = String(truck.label || truck.id);
    const labelWidth = Math.max(100, label.length * 6.2 + 14);
    ctx.fillStyle = "rgba(6, 13, 24, 0.91)";
    ctx.strokeStyle = selected ? "rgba(45, 212, 191, 0.8)" : "rgba(148, 163, 184, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(screen.x + 13, screen.y - 16, labelWidth, 23, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f3f6f5";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, screen.x + 20, screen.y - 5);
  }
}

function drawTrucks(p) {
  if (!state.layers.trucks) return;
  for (const truck of state.trucks) {
    if (state.cityFilter !== "all" && truck.homeCityId !== state.cityFilter) continue;
    const position = truckPosition(truck);
    if (!position) continue;
    const screen = p.toScreen(position.lat, position.lng);
    if (screen.x < -40 || screen.x > state.size.width + 40 || screen.y < -40 || screen.y > state.size.height + 40) continue;
    drawTruckMarker(truck, p);
  }
}

function drawLand(p) {
  const focused = state.cityFilter !== "all";
  for (const city of state.graph.cities) {
    if (city.isIntercity) continue;
    const dim = focused && city.id !== state.cityFilter;
    const alpha = dim ? 0.28 : 1;

    if (city.polygon?.length) {
      ctx.beginPath();
      city.polygon.forEach((point, index) => {
        const screen = p.toScreen(point.lat, point.lng);
        if (index === 0) ctx.moveTo(screen.x, screen.y);
        else ctx.lineTo(screen.x, screen.y);
      });
      ctx.closePath();
      ctx.fillStyle = `rgba(45, 212, 191, ${0.028 * alpha})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(45, 212, 191, ${0.2 * alpha})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const water of city.waterPolys || []) {
      ctx.beginPath();
      water.forEach((point, index) => {
        const screen = p.toScreen(point.lat, point.lng);
        if (index === 0) ctx.moveTo(screen.x, screen.y);
        else ctx.lineTo(screen.x, screen.y);
      });
      ctx.closePath();
      ctx.fillStyle = `rgba(14, 116, 144, ${0.18 * alpha})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.22 * alpha})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    for (const river of city.rivers || []) {
      if (!river.points?.length) continue;
      ctx.beginPath();
      river.points.forEach((point, index) => {
        const screen = p.toScreen(point.lat, point.lng);
        if (index === 0) ctx.moveTo(screen.x, screen.y);
        else ctx.lineTo(screen.x, screen.y);
      });
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.22 * alpha})`;
      ctx.lineWidth = clamp(river.width * p.scale * 2.2, 1.5, 12);
      ctx.stroke();
    }
  }
}

function edgeVisible(edge) {
  if (edge.cityId === INTERCITY_CITY_ID) return state.layers.highway;
  if (state.cityFilter !== "all" && edge.cityId !== state.cityFilter) {
    return false;
  }
  if (edge.roadClass === "local") return state.layers.local;
  if (edge.roadClass === "arterial") return state.layers.arterial;
  return state.layers.highway;
}

function edgeAlpha(edge) {
  let alpha =
    edge.roadClass === "local"
      ? 0.34
      : edge.roadClass === "arterial"
        ? 0.58
        : edge.roadClass === "highway"
          ? 0.74
          : 0.84;
  if (edge.cityId === INTERCITY_CITY_ID) alpha *= 0.92;
  if (state.cityFilter !== "all") {
    if (edge.cityId === INTERCITY_CITY_ID) alpha *= 0.34;
    else if (edge.cityId !== state.cityFilter) alpha *= 0.08;
  }
  if (state.activeRouteId != null) {
    alpha = edge.routeId === state.activeRouteId ? 0.95 : alpha * 0.16;
  }
  return alpha;
}

function edgeWidth(edge) {
  const base =
    edge.roadClass === "local"
      ? 0.9
      : edge.roadClass === "arterial"
        ? 1.35
        : edge.roadClass === "highway"
          ? 1.9
          : 2.5;
  const scale = clamp(p.scale / 1250, 0.62, 3.1);
  return base * scale * (edge.cityId === INTERCITY_CITY_ID ? 1.16 : 1);
}

function drawEdges(p) {
  const { width, height } = state.size;
  const margin = 70;
  const pathEdges =
    state.path && state.path.edgeIds.length
      ? new Set(state.path.edgeIds)
      : null;
  ctx.lineCap = "round";

  for (const edge of state.graph.edges) {
    if (!edgeVisible(edge)) continue;
    if (state.activeRouteId != null && edge.routeId === state.activeRouteId) {
      continue;
    }
    if (pathEdges && pathEdges.has(edge.id)) continue;
    const a = state.graph.nodes[edge.from];
    const b = state.graph.nodes[edge.to];
    const sa = p.toScreen(a.lat, a.lng);
    const sb = p.toScreen(b.lat, b.lng);
    if (
      (sa.x < -margin && sb.x < -margin) ||
      (sa.x > width + margin && sb.x > width + margin) ||
      (sa.y < -margin && sb.y < -margin) ||
      (sa.y > height + margin && sb.y > height + margin)
    ) {
      continue;
    }
    ctx.globalAlpha = edgeAlpha(edge);
    ctx.strokeStyle = ROAD_CLASS[edge.roadClass]?.color || "#4c6484";
    ctx.lineWidth = edgeWidth(edge);
    ctx.beginPath();
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawHighlights(p) {
  if (state.activeRouteId != null) {
    const route = state.graph.routes[state.activeRouteId];
    if (route) {
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = "#2dd4bf";
      ctx.shadowColor = "rgba(45, 212, 191, 0.7)";
      ctx.shadowBlur = 12;
      ctx.lineCap = "round";
      for (const edgeId of route.edgeIds) {
        const edge = state.graph.edges[edgeId];
        if (!edgeVisible(edge)) continue;
        const a = state.graph.nodes[edge.from];
        const b = state.graph.nodes[edge.to];
        const sa = p.toScreen(a.lat, a.lng);
        const sb = p.toScreen(b.lat, b.lng);
        ctx.lineWidth = edgeWidth(edge) + 1.8;
        ctx.beginPath();
        ctx.moveTo(sa.x, sa.y);
        ctx.lineTo(sb.x, sb.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (state.path && state.path.edgeIds.length) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(45, 212, 191, 0.8)";
    ctx.shadowBlur = 16;
    ctx.strokeStyle = "#f8fafc";
    for (const edgeId of state.path.edgeIds) {
      const edge = state.graph.edges[edgeId];
      if (!edge) continue;
      const a = state.graph.nodes[edge.from];
      const b = state.graph.nodes[edge.to];
      const sa = p.toScreen(a.lat, a.lng);
      const sb = p.toScreen(b.lat, b.lng);
      ctx.lineWidth = clamp(edgeWidth(edge) + 2.8, 3, 7);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#2dd4bf";
    for (const edgeId of state.path.edgeIds) {
      const edge = state.graph.edges[edgeId];
      if (!edge) continue;
      const a = state.graph.nodes[edge.from];
      const b = state.graph.nodes[edge.to];
      const sa = p.toScreen(a.lat, a.lng);
      const sb = p.toScreen(b.lat, b.lng);
      ctx.lineWidth = clamp(edgeWidth(edge) + 0.9, 2, 4);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function nodeVisible(node) {
  if (state.cityFilter === "all") return true;
  return (
    node.cityId === state.cityFilter || node.cityId === INTERCITY_CITY_ID
  );
}

function drawNodes(p) {
  if (!state.layers.nodes) return;
  const { width, height } = state.size;
  const margin = 30;
  const scale = clamp(p.scale / 1400, 0.7, 2.4);

  for (const node of state.graph.nodes) {
    if (!nodeVisible(node)) continue;
    const screen = p.toScreen(node.lat, node.lng);
    if (
      screen.x < -margin ||
      screen.x > width + margin ||
      screen.y < -margin ||
      screen.y > height + margin
    ) {
      continue;
    }
    let alpha = 1;
    if (state.cityFilter !== "all") {
      if (node.cityId === INTERCITY_CITY_ID) alpha = 0.4;
      else if (node.cityId !== state.cityFilter) alpha = 0.1;
    }
    const base =
      node.kind === NODE_KIND.gateway
        ? 4.1
        : node.kind === NODE_KIND.depot
          ? 3.1
          : node.kind === NODE_KIND.waypoint
            ? 2.2
            : 1.35;
    const radius = base * scale;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = cityColor(node.cityId);
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, radius, 0, Math.PI * 2);
    ctx.fill();

    if (node.kind === NODE_KIND.gateway) {
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = "rgba(232, 238, 248, 0.7)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, radius + 2.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const highlighted = new Set(
    [state.selectedNodeId, state.hoverNodeId].filter(
      (value) => value != null,
    ),
  );
  for (const id of highlighted) {
    const node = state.graph.nodes[id];
    if (!node || !nodeVisible(node)) continue;
    const screen = p.toScreen(node.lat, node.lng);
    const radius = (node.kind === NODE_KIND.gateway ? 6.2 : 4.4) * scale;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, radius + 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (const [id, color, label] of [
    [state.startId, "#34d399", "A"],
    [state.endId, "#fb7185", "B"],
  ]) {
    if (id == null) continue;
    const node = state.graph.nodes[id];
    if (!node) continue;
    const screen = p.toScreen(node.lat, node.lng);
    ctx.globalAlpha = 1;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(6, 13, 24, 0.9)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#04121a";
    ctx.font = "800 8px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, screen.x, screen.y + 0.5);
  }
  ctx.globalAlpha = 1;
}

function drawLabels(p) {
  if (!state.layers.labels) return;
  const { width, height } = state.size;

  for (const city of state.graph.cities) {
    if (city.isIntercity) continue;
    const screen = p.toScreen(city.center.lat, city.center.lng);
    if (
      screen.x < -80 ||
      screen.x > width + 80 ||
      screen.y < -40 ||
      screen.y > height + 40
    ) {
      continue;
    }
    const focused = state.cityFilter === "all" || state.cityFilter === city.id;
    ctx.globalAlpha = focused ? 1 : 0.25;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = cityColor(city.id);
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.fillText(city.name, screen.x, screen.y - 8);
    ctx.fillStyle = "rgba(232, 238, 248, 0.65)";
    ctx.font = "600 9.5px system-ui, sans-serif";
    const stats = graphStats(state.graph, city.id);
    ctx.fillText(
      `${stats.nodes} nodes · ${formatKm(stats.totalKm)}`,
      screen.x,
      screen.y + 7,
    );
    ctx.shadowBlur = 0;
  }

  if (p.scale > 950) {
    for (const node of state.graph.nodes) {
      if (node.kind !== NODE_KIND.gateway) continue;
      if (!nodeVisible(node)) continue;
      const screen = p.toScreen(node.lat, node.lng);
      if (
        screen.x < -60 ||
        screen.x > width + 60 ||
        screen.y < -30 ||
        screen.y > height + 30
      ) {
        continue;
      }
      ctx.globalAlpha = 0.78;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
      ctx.shadowBlur = 5;
      ctx.fillStyle = "rgba(232, 238, 248, 0.8)";
      ctx.font = "600 9px system-ui, sans-serif";
      ctx.fillText(node.label || `Gateway ${node.id}`, screen.x + 9, screen.y);
      ctx.shadowBlur = 0;
    }
  }

  if (state.activeRouteId != null) {
    const route = state.graph.routes[state.activeRouteId];
    if (route && route.edgeIds.length) {
      const edge = state.graph.edges[route.edgeIds[Math.floor(route.edgeIds.length / 2)]];
      const a = state.graph.nodes[edge.from];
      const b = state.graph.nodes[edge.to];
      const screen = p.toScreen((a.lat + b.lat) / 2, (a.lng + b.lng) / 2);
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.shadowColor = "rgba(0, 0, 0, 0.9)";
      ctx.shadowBlur = 8;
      ctx.fillStyle = "#2dd4bf";
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillText(route.name, screen.x, screen.y - 6);
      ctx.shadowBlur = 0;
    }
  }
  ctx.globalAlpha = 1;
}

function niceDistance(value) {
  const power = 10 ** Math.floor(Math.log10(value));
  const normalized = value / power;
  const step = normalized < 1.5 ? 1 : normalized < 3.5 ? 2 : normalized < 7.5 ? 5 : 10;
  return step * power;
}

function drawScaleBar(p) {
  const { width, height } = state.size;
  if (width < 560) return;
  const kmPerPixel = 111.32 / p.scale;
  let distance = niceDistance(kmPerPixel * 90);
  let length = distance / kmPerPixel;
  if (length > width * 0.4) {
    distance /= 2;
    length /= 2;
  }
  const x = width - 24 - length;
  const y = height - 42;
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = "rgba(232, 238, 248, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + length, y);
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x, y + 4);
  ctx.moveTo(x + length, y - 4);
  ctx.lineTo(x + length, y + 4);
  ctx.stroke();
  ctx.fillStyle = "rgba(232, 238, 248, 0.75)";
  ctx.font = "600 10px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(
    distance >= 1 ? `${distance} km` : `${distance.toFixed(1)} km`,
    x + length / 2,
    y - 7,
  );
  ctx.globalAlpha = 1;
}

/* ------------------------------------------------------------------ */
/* Panels                                                              */
/* ------------------------------------------------------------------ */

function buildCityChips() {
  const chips = [
    { id: "all", name: "All cities", color: "#94a3b8" },
    ...state.graph.cities
      .filter((city) => !city.isIntercity)
      .map((city) => ({
        id: city.id,
        name: city.name,
        color: cityColor(city.id),
      })),
  ];
  $("city-chips").innerHTML = chips
    .map(
      (chip) => `
        <button class="city-chip" type="button" data-city="${chip.id}" style="--chip-color:${chip.color}">
          <span class="dot" style="background:${chip.color};box-shadow:0 0 8px ${chip.color}"></span>
          ${chip.name}
        </button>`,
    )
    .join("");
  for (const button of $("city-chips").querySelectorAll(".city-chip")) {
    button.addEventListener("click", () => {
      const value = button.dataset.city;
      setCityFilter(value === "all" ? "all" : Number(value));
    });
  }
  refreshChips();
}

function refreshChips() {
  for (const button of $("city-chips").querySelectorAll(".city-chip")) {
    const value = button.dataset.city;
    const active =
      (value === "all" && state.cityFilter === "all") ||
      (value !== "all" && Number(value) === state.cityFilter);
    button.classList.toggle("active", active);
  }
}

function selectTruck(truckId) {
  state.selectedTruckId = truckId;
  refreshFleetPanel();
  requestRender();
}

function findNearestTruck(x, y) {
  if (!state.layers.trucks) return null;
  const p = projection();
  let nearest = null;
  let nearestDistance = 20;
  for (const truck of state.trucks) {
    if (state.cityFilter !== "all" && truck.homeCityId !== state.cityFilter) continue;
    const position = truckPosition(truck);
    if (!position) continue;
    const screen = p.toScreen(position.lat, position.lng);
    const distance = Math.hypot(screen.x - x, screen.y - y);
    if (distance < nearestDistance) {
      nearest = truck;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function refreshFleetPanel() {
  if (state.backendControlled) {
    refreshBackendFleetPanel();
    return;
  }
  const visibleTrucks = state.cityFilter === "all"
    ? state.trucks
    : state.trucks.filter((truck) => truck.homeCityId === state.cityFilter);
  const moving = visibleTrucks.filter((truck) => truck.status === "MOVING").length;
  const arrived = visibleTrucks.filter((truck) => truck.status === "ARRIVED").length;
  $("sim-stat-total").textContent = String(visibleTrucks.length);
  $("sim-stat-moving").textContent = String(moving);
  $("sim-stat-delayed").textContent = String(arrived);
  $("sim-stat-distance").textContent = `${(state.distanceTravelledM / 1000).toFixed(1)} km`;
  $("fleet-count").textContent = `${visibleTrucks.length} trucks`;
  $("simulation-clock").textContent = new Date(state.simulationSeconds * 1000).toISOString().slice(11, 16);
  $("simulation-toggle").textContent = state.simulationRunning ? "Pause simulation" : "Resume simulation";
  $("simulation-toggle").classList.toggle("button-primary", state.simulationRunning);

  if (state.routesLoading) {
    $("fleet-list").innerHTML = '<p class="empty">Building the live route set…</p>';
  } else if (!visibleTrucks.length) {
    $("fleet-list").innerHTML = '<p class="empty">No trucks for this city yet.</p>';
  } else {
    $("fleet-list").innerHTML = visibleTrucks.map((truck) => {
      const progress = Math.round((truck.progressM / truck.distanceM) * 100);
      const selected = truck.id === state.selectedTruckId;
      return `
        <button class="fleet-row ${selected ? "selected" : ""}" type="button" data-truck-id="${truck.id}">
          <span class="fleet-row-status ${truckStatusClass(truck)}"></span>
          <span class="fleet-row-main"><strong>${escapeHtml(truck.label || truck.id)}</strong><small>${escapeHtml(truck.routeName)} · ${escapeHtml(truck.driver)}</small><span class="fleet-progress"><i style="width:${progress}%"></i></span></span>
          <span class="fleet-row-meta"><b>${truck.status === "ARRIVED" ? "Arrived" : `${(truck.speedKph * state.simulationSpeed).toFixed(1)} km/h`}</b><small>${progress}%</small></span>
        </button>`;
    }).join("");
  }

  const selectedTruck = state.trucks.find((truck) => truck.id === state.selectedTruckId);
  if (!selectedTruck) {
    $("selected-truck").innerHTML = '<p class="empty">Choose a moving truck on the map or in the fleet list.</p>';
  } else {
    const position = truckPosition(selectedTruck);
    const remainingKm = Math.max(0, selectedTruck.distanceM - selectedTruck.progressM) / 1000;
    const remainingSeconds = selectedTruck.speedKph > 0 ? (remainingKm / selectedTruck.speedKph) * 3600 : 0;
    const progress = Math.round((selectedTruck.progressM / selectedTruck.distanceM) * 100);
    $("selected-truck").innerHTML = `
      <div class="selected-truck-heading"><span class="fleet-row-status ${truckStatusClass(selectedTruck)}"></span><strong>${escapeHtml(selectedTruck.label || selectedTruck.id)}</strong><span class="status-chip ${truckStatusClass(selectedTruck)}">${truckStatusLabel(selectedTruck)}</span></div>
      <div class="selected-truck-route"><span>Current trip</span><strong>${selectedTruck.routeName}</strong><small>${selectedTruck.driver} · ${selectedTruck.loadTons.toFixed(1)} t cargo</small></div>
      <div class="selected-truck-stats"><div><span>Speed</span><strong>${selectedTruck.status === "ARRIVED" ? "0" : (selectedTruck.speedKph * state.simulationSpeed).toFixed(1)} km/h</strong></div><div><span>Remaining</span><strong>${formatKm(remainingKm)}</strong></div><div><span>ETA</span><strong>${formatDuration(remainingSeconds / state.simulationSpeed)}</strong></div><div><span>Fuel</span><strong>${selectedTruck.fuelPercent.toFixed(0)}%</strong></div></div>
      <div class="selected-truck-location"><span>Simulated GPS</span><code>${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}</code></div>
      <div class="selected-truck-progress"><i style="width:${progress}%"></i></div>`;
  }

  const cities = state.graph.cities.filter((city) => !city.isIntercity);
  $("city-breakdown").innerHTML = cities.map((city) => {
    const cityTrucks = state.trucks.filter((truck) => truck.homeCityId === city.id);
    const cityMoving = cityTrucks.filter((truck) => truck.status === "MOVING").length;
    return `<div class="city-breakdown-row"><span class="dot" style="background:${cityColor(city.id)};box-shadow:0 0 6px ${cityColor(city.id)}"></span><strong>${city.name}</strong><span class="muted">${cityTrucks.length} trucks</span><span class="muted">${cityMoving} moving</span></div>`;
  }).join("");
}

function refreshBackendFleetPanel() {
  const visibleTrucks = state.cityFilter === "all"
    ? state.trucks
    : state.trucks.filter((truck) => truck.homeCityId === state.cityFilter);
  const moving = visibleTrucks.filter((truck) => truck.status === "MOVING").length;
  $("sim-stat-total").textContent = String(visibleTrucks.length);
  $("sim-stat-moving").textContent = String(moving);
  $("sim-stat-delayed").textContent = "—";
  $("sim-stat-distance").textContent = "Not reported";
  $("fleet-count").textContent = visibleTrucks.length + " trucks";
  $("simulation-clock").textContent = "BACKEND";
  const clockLabel = document.querySelector(".simulation-clock span:nth-of-type(2)");
  if (clockLabel) clockLabel.textContent = "DATA";
  const statLabels = document.querySelectorAll(".stat-grid .stat > span");
  if (statLabels[1]) statLabels[1].textContent = "On trip";
  if (statLabels[2]) statLabels[2].textContent = "Delay data";
  $("simulation-toggle").textContent = "Backend controlled";
  $("simulation-toggle").disabled = true;
  $("simulation-reset").disabled = true;
  $("simulation-speed").disabled = true;

  if (!visibleTrucks.length) {
    $("fleet-list").innerHTML = '<p class="empty">No backend vehicles for this city yet.</p>';
  } else {
    $("fleet-list").innerHTML = visibleTrucks.map((truck) => {
      const progress = truck.distanceM > 0 ? Math.max(0, Math.min(100, Math.round((truck.progressM / truck.distanceM) * 100))) : 0;
      const selected = truck.id === state.selectedTruckId;
      const statusClass = truckStatusClass(truck);
      const progressText = truck.moving === true ? "Moving" : truck.moving === false ? "Stopped" : truck.tripStatus === "DRAFT" ? "Planned" : truck.tripStatus === "ONGOING" ? "Not reported" : "—";
      return '<button class="fleet-row ' + (selected ? "selected" : "") + '" type="button" data-truck-id="' + escapeHtml(truck.id) + '">'
        + '<span class="fleet-row-status ' + statusClass + '"></span>'
        + '<span class="fleet-row-main"><strong>' + escapeHtml(truck.label || truck.id) + '</strong><small>' + escapeHtml(truck.routeName) + ' · ' + escapeHtml(truck.driver) + '</small><span class="fleet-progress"><i style="width:' + progress + '%"></i></span></span>'
        + '<span class="fleet-row-meta"><b>' + escapeHtml(truckStatusLabel(truck)) + '</b><small>' + progressText + '</small></span></button>';
    }).join("");
  }

  const selectedTruck = state.trucks.find((truck) => truck.id === state.selectedTruckId);
  if (!selectedTruck) {
    $("selected-truck").innerHTML = '<p class="empty">No backend vehicle is selected.</p>';
  } else {
    const position = truckPosition(selectedTruck);
    const positionText = position ? position.lat.toFixed(5) + ", " + position.lng.toFixed(5) : "No saved location";
    const remainingText = selectedTruck.tripStatus === "DRAFT" && selectedTruck.distanceM > 0
      ? formatKm(selectedTruck.distanceM / 1000)
      : selectedTruck.tripStatus === "ONGOING" ? "Not reported" : "—";
    const progress = selectedTruck.distanceM > 0
      ? Math.max(0, Math.min(100, Math.round((selectedTruck.progressM / selectedTruck.distanceM) * 100)))
      : 0;
    const etaText = selectedTruck.etaAt ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(selectedTruck.etaAt)) : "Not available";
    const progressText = selectedTruck.moving === true
      ? "Vehicle is moving; GPS refreshed from telemetry"
      : selectedTruck.moving === false
        ? "Vehicle is stopped; GPS refreshed from telemetry"
        : selectedTruck.tripStatus === "DRAFT"
      ? "Planned; movement telemetry is not reported"
      : selectedTruck.tripStatus === "ONGOING"
        ? "Trip progress is not reported"
        : "No active saved trip";
    $("selected-truck").innerHTML = '<div class="selected-truck-heading"><span class="fleet-row-status ' + truckStatusClass(selectedTruck) + '"></span><strong>'
      + escapeHtml(selectedTruck.label || selectedTruck.id) + '</strong><span class="status-chip ' + truckStatusClass(selectedTruck) + '">'
      + escapeHtml(truckStatusLabel(selectedTruck)) + '</span></div>'
      + '<div class="selected-truck-route"><span>Assigned trip</span><strong>' + escapeHtml(selectedTruck.routeName) + '</strong><small>'
      + escapeHtml(selectedTruck.driver) + ' · ' + selectedTruck.loadTons.toFixed(1) + ' t cargo</small></div>'
      + '<div class="selected-truck-stats"><div><span>Speed</span><strong>' + (selectedTruck.liveSpeedKph == null ? "Not reported" : escapeHtml(selectedTruck.liveSpeedKph.toFixed(1) + " km/h")) + '</strong></div><div><span>Planned distance</span><strong>'
      + escapeHtml(remainingText) + '</strong></div><div><span>ETA</span><strong>' + escapeHtml(etaText) + '</strong></div><div><span>Fuel</span><strong>Not reported</strong></div></div>'
      + '<div class="selected-truck-location"><span>Saved location</span><code>' + escapeHtml(positionText) + '</code></div>'
      + '<div class="selected-truck-progress"><i style="width:' + progress + '%"></i></div><small class="backend-progress-label">'
      + escapeHtml(progressText) + '</small>';
  }

  const cities = state.graph.cities.filter((city) => !city.isIntercity);
  $("city-breakdown").innerHTML = cities.map((city) => {
    const cityTrucks = state.trucks.filter((truck) => truck.homeCityId === city.id);
    const cityMoving = cityTrucks.filter((truck) => truck.status === "MOVING").length;
    return '<div class="city-breakdown-row"><span class="dot" style="background:' + cityColor(city.id) + ';box-shadow:0 0 6px '
      + cityColor(city.id) + '"></span><strong>' + escapeHtml(city.name) + '</strong><span class="muted">'
      + cityTrucks.length + ' trucks</span><span class="muted">' + cityMoving + ' on trip</span></div>';
  }).join("");
}

function advanceSimulation(timestamp) {
  const elapsed = state.lastFrameAt ? Math.min(0.12, (timestamp - state.lastFrameAt) / 1000) : 0;
  state.lastFrameAt = timestamp;
  if (state.simulationRunning && elapsed > 0) {
    const simulatedSeconds = elapsed * state.simulationSpeed;
    state.simulationSeconds += simulatedSeconds;
    let moved = false;
    for (const truck of state.trucks) {
      if (truck.status === "ARRIVED") continue;
      const traveled = (truck.speedKph / 3.6) * simulatedSeconds;
      const previousProgressM = truck.progressM;
      truck.progressM = Math.min(truck.distanceM, truck.progressM + traveled);
      const actualTravelM = truck.progressM - previousProgressM;
      if (actualTravelM <= 0) continue;
      truck.status = truck.progressM >= truck.distanceM ? "ARRIVED" : "MOVING";
      truck.distanceDrivenM += actualTravelM;
      state.distanceTravelledM += actualTravelM;
      truck.fuelPercent = Math.max(8, truck.fuelPercent - (actualTravelM / 1000) * 0.035);
      moved = true;
    }
    if (moved) state.telemetryDirty = true;
  }
  void publishTelemetrySnapshot(false);
  if (timestamp - state.lastPanelRefreshAt > 500) {
    state.lastPanelRefreshAt = timestamp;
    refreshFleetPanel();
  }
  renderNow();
  window.requestAnimationFrame(advanceSimulation);
}

function refreshStats() {
  const stats = graphStats(state.graph, state.cityFilter);
  $("stat-nodes").textContent = stats.nodes.toLocaleString();
  $("stat-edges").textContent = stats.edges.toLocaleString();
  $("stat-km").textContent = formatKm(stats.totalKm);
  $("stat-degree").textContent = stats.avgDegree.toFixed(2);
  const intercityRoutes = state.graph.routes.filter(
    (route) => route.cityId === INTERCITY_CITY_ID,
  ).length;
  $("stat-routes").textContent = String(
    state.cityFilter === "all" || state.cityFilter === INTERCITY_CITY_ID
      ? stats.routes
      : stats.routes + intercityRoutes,
  );
  $("stat-components").textContent = String(
    state.validation?.stats.components ?? "—",
  );
  $("overview-sub").textContent =
    state.cityFilter === "all"
      ? "All three cities plus inter-city corridors"
      : `${cityName(state.cityFilter)} · ${cityCode(state.cityFilter)} · WGS84`;

  const rows = state.graph.cities.map((city) => {
    const cityStats = graphStats(state.graph, city.id);
    const dot =
      city.id === INTERCITY_CITY_ID
        ? `<span class="dot" style="background:#94a3b8"></span>`
        : `<span class="dot" style="background:${cityColor(city.id)};box-shadow:0 0 6px ${cityColor(city.id)}"></span>`;
    return `
      <div class="city-breakdown-row">
        ${dot}
        <strong>${city.name}</strong>
        <span class="muted">${cityStats.nodes} nodes</span>
        <span class="muted">${formatKm(cityStats.totalKm)}</span>
      </div>`;
  });
  $("graph-city-breakdown").innerHTML = rows.join("");
}

function refreshValidation() {
  const element = $("validation");
  if (!state.validation) {
    element.textContent = "checking…";
    element.className = "badge";
    return;
  }
  if (state.validation.ok) {
    element.textContent = "✓ Valid graph";
    element.className = "badge badge-valid";
    element.title = state.validation.warnings.length
      ? state.validation.warnings.join("\n")
      : "All nodes connected, no duplicate edges, binary round-trip checked.";
  } else {
    element.textContent = `${state.validation.errors.length} issue(s)`;
    element.className = "badge badge-error";
    element.title = state.validation.errors.join("\n");
  }
}

function refreshInspector() {
  const container = $("inspector");
  const node =
    state.selectedNodeId != null
      ? state.graph.nodes[state.selectedNodeId]
      : null;
  if (!node) {
    container.innerHTML =
      '<p class="empty">Click any node on the map to inspect its lat/lng, city and local connectivity.</p>';
    return;
  }
  const degree = nodeDegree(state.graph, node.id);
  const edges = state.graph.edges.filter(
    (edge) => edge.from === node.id || edge.to === node.id,
  );
  const classes = [
    ...new Set(edges.map((edge) => edge.roadClass)),
  ];
  container.innerHTML = `
    <div class="node-title">
      <strong>${node.label || `Node ${node.id}`}</strong>
      <span class="kind">${KIND_LABELS[node.kind] || "Node"}</span>
    </div>
    <div class="node-coords">
      <div class="coord-box"><span>Latitude</span><code>${node.lat.toFixed(6)}</code></div>
      <div class="coord-box"><span>Longitude</span><code>${node.lng.toFixed(6)}</code></div>
    </div>
    <div class="node-meta">
      <span class="meta-pill">City <strong>${cityName(node.cityId)}</strong></span>
      <span class="meta-pill">ID <strong>${node.id}</strong></span>
      <span class="meta-pill">Degree <strong>${degree}</strong></span>
      <span class="meta-pill">Edges <strong>${edges.length}</strong></span>
      ${classes
        .map(
          (roadClass) =>
            `<span class="meta-pill">${ROAD_CLASS[roadClass].label}</span>`,
        )
        .join("")}
    </div>
    <div class="node-actions">
      <button class="button button-quiet" type="button" data-action="copy-coords">Copy lat/lng</button>
      <button class="button button-quiet" type="button" data-action="set-start">Set start</button>
      <button class="button button-quiet" type="button" data-action="set-end">Set end</button>
    </div>`;
}

function refreshPlanner() {
  const container = $("planner");
  const start =
    state.startId != null ? state.graph.nodes[state.startId] : null;
  const end = state.endId != null ? state.graph.nodes[state.endId] : null;

  if (!start) {
    container.innerHTML =
      '<p class="empty">Click a start node, then a destination node. Route weights can be distance or travel time.</p>';
    return;
  }

  const rows = [
    `<div class="planner-row">
       <span class="marker marker-start">A</span>
       <div class="planner-copy">
         <strong>${start.label || `Node ${start.id}`}</strong>
         <span>${cityName(start.cityId)} · ${start.lat.toFixed(6)}, ${start.lng.toFixed(6)}</span>
       </div>
     </div>`,
  ];
  if (end) {
    rows.push(`<div class="planner-row">
       <span class="marker marker-end">B</span>
       <div class="planner-copy">
         <strong>${end.label || `Node ${end.id}`}</strong>
         <span>${cityName(end.cityId)} · ${end.lat.toFixed(6)}, ${end.lng.toFixed(6)}</span>
       </div>
     </div>`);
  }

  let body = rows.join("");
  if (end) {
    if (state.path) {
      const nodePreview =
        state.path.nodeIds.length <= 14
          ? state.path.nodeIds.join(" → ")
          : `${state.path.nodeIds.slice(0, 8).join(" → ")} → … → ${state.path.nodeIds
              .slice(-4)
              .join(" → ")}`;
      body += `
        <div class="path-summary">
          <div><span>Distance</span><strong>${(state.path.distanceM / 1000).toFixed(2)} km</strong></div>
          <div><span>Travel time</span><strong>${formatDuration(state.path.timeS)}</strong></div>
          <div><span>Nodes</span><strong>${state.path.nodeIds.length}</strong></div>
        </div>
        <div class="path-nodes">${nodePreview}</div>
        <div class="planner-actions">
          <button class="button button-quiet" type="button" data-action="copy-path">Copy path IDs</button>
          <button class="button button-quiet" type="button" data-action="swap">Swap A/B</button>
          <button class="button button-quiet" type="button" data-action="clear">Clear</button>
        </div>`;
    } else {
      body += `
        <p class="empty">No path exists between those nodes in the current graph.</p>
        <div class="planner-actions">
          <button class="button button-quiet" type="button" data-action="clear">Clear</button>
        </div>`;
    }
  } else {
    body += `
      <p class="empty">Now click a destination node to calculate a route.</p>
      <div class="planner-actions">
        <button class="button button-quiet" type="button" data-action="clear">Clear</button>
      </div>`;
  }
  container.innerHTML = body;
}

function refreshRouteList() {
  const container = $("route-list");
  const visibleRoutes = state.graph.routes.filter(
    (route) =>
      state.cityFilter === "all" ||
      route.cityId === state.cityFilter ||
      route.cityId === INTERCITY_CITY_ID,
  );
  $("route-count").textContent = `${visibleRoutes.length} routes`;

  const groups = state.graph.cities
    .map((city) => ({
      city,
      routes: visibleRoutes.filter((route) => route.cityId === city.id),
    }))
    .filter((group) => group.routes.length > 0);

  container.innerHTML = groups
    .map((group) => {
      const dot = group.city.isIntercity
        ? '<span class="dot" style="background:#94a3b8"></span>'
        : `<span class="dot" style="background:${cityColor(group.city.id)};box-shadow:0 0 6px ${cityColor(group.city.id)}"></span>`;
      const rows = group.routes
        .slice()
        .sort((a, b) => b.distanceM - a.distanceM)
        .map((route) => {
          const active = route.id === state.activeRouteId;
          return `
            <button class="route-row ${active ? "active" : ""}" type="button" data-route="${route.id}">
              <div class="route-main">
                <strong>${route.name}<span class="road-badge road-${route.roadClass}">${ROAD_CLASS[route.roadClass].label}</span></strong>
                <small>${route.edgeIds.length} edges · ${cityName(route.cityId)}</small>
              </div>
              <span class="route-km">${(route.distanceM / 1000).toFixed(1)} km</span>
            </button>`;
        })
        .join("");
      return `<div class="route-group-label">${dot}${group.city.name}</div>${rows}`;
    })
    .join("");
}

function refreshFileInfo() {
  $("bin-size").textContent = state.binBytes
    ? `${(state.binBytes.byteLength / 1024).toFixed(1)} KiB · ${state.graph.meta.counts.arcs.toLocaleString()} arcs`
    : "—";
  $("json-size").textContent = state.jsonBytes
    ? `${(state.jsonBytes.byteLength / 1024).toFixed(1)} KiB · inspectable`
    : "—";
}

function refreshAll() {
  refreshChips();
  refreshStats();
  refreshValidation();
  refreshInspector();
  refreshPlanner();
  refreshRouteList();
  refreshFileInfo();
  refreshFleetPanel();
  renderNow();
}

function refreshSelection() {
  refreshInspector();
  refreshPlanner();
  renderNow();
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

function syncUrl() {
  const params = new URLSearchParams(window.location.search);
  for (const key of ["city", "seed", "from", "to"]) params.delete(key);
  if (state.cityFilter !== "all") params.set("city", String(state.cityFilter));
  if (state.seed !== DEFAULT_SEED) params.set("seed", String(state.seed));
  const query = params.toString();
  const next = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.replaceState(null, "", next);
}

function setCityFilter(filter) {
  state.cityFilter = filter;
  state.activeRouteId = null;
  state.selectedNodeId = null;
  state.startId = null;
  state.endId = null;
  state.path = null;
  syncUrl();
  fitToFilter();
  refreshAll();
}

function regenerate(seed) {
  try {
    const graph = generateNetwork(seed);
    const validation = validateNetwork(graph);
    const binBytes = encodeBinary(graph);
    const jsonBytes = new TextEncoder().encode(
      `${JSON.stringify(graph, null, 2)}\n`,
    );
    state.graph = graph;
    state.validation = validation;
    state.seed = seed;
    state.binBytes = binBytes;
    state.jsonBytes = jsonBytes;
    state.cityFilter = "all";
    state.selectedNodeId = null;
    state.hoverNodeId = null;
    state.startId = null;
    state.endId = null;
    state.path = null;
    state.activeRouteId = null;
    $("seed-input").value = String(seed);
    syncUrl();
    buildCityChips();
    fitToFilter();
    refreshAll();
    if (validation.ok) {
      showStatus(
        `Generated ${graph.nodes.length.toLocaleString()} nodes · ${graph.edges.length.toLocaleString()} edges · seed ${seed}`,
        "success",
      );
    } else {
      showStatus(
        `Graph generated with ${validation.errors.length} validation issue(s).`,
        "error",
      );
    }
  } catch (error) {
    console.error(error);
    showStatus(`Generation failed: ${error.message}`, "error");
  }
}

function recomputePath() {
  if (state.startId == null || state.endId == null) {
    state.path = null;
    return;
  }
  state.path = dijkstra(
    state.graph,
    state.startId,
    state.endId,
    state.pathMode,
  );
  if (!state.path) {
    showStatus(
      "No route found between those nodes. Try a different pair.",
      "error",
    );
  }
}

function handleNodeClick(node) {
  if (!node) {
    state.selectedNodeId = null;
    refreshSelection();
    return;
  }
  state.selectedNodeId = node.id;
  if (state.startId == null || (state.startId != null && state.endId != null)) {
    state.startId = node.id;
    state.endId = null;
    state.path = null;
    showStatus(
      `Start set: ${node.label || `node ${node.id}`}. Click a destination.`,
      "info",
    );
  } else if (node.id !== state.startId) {
    state.endId = node.id;
    recomputePath();
  }
  refreshSelection();
}

function goToNode(id) {
  const node = state.graph.nodes[id];
  if (!node) {
    showStatus(
      `Node ${id} does not exist (valid IDs: 0–${state.graph.nodes.length - 1}).`,
      "error",
    );
    return;
  }
  if (node.cityId === INTERCITY_CITY_ID) {
    state.cityFilter = "all";
  } else if (state.cityFilter !== "all" && node.cityId !== state.cityFilter) {
    state.cityFilter = node.cityId;
  }
  state.activeRouteId = null;
  enableGraphLayers();
  state.selectedNodeId = node.id;
  state.view.centerLat = node.lat;
  state.view.centerLng = node.lng;
  state.view.zoom = Math.max(state.view.zoom, 10.7);
  syncUrl();
  refreshAll();
  showStatus(`Jumped to node ${node.id}.`, "success");
}

function setAsStart(node) {
  state.startId = node.id;
  state.endId = null;
  state.path = null;
  state.selectedNodeId = node.id;
  showStatus(
    `Start set: ${node.label || `node ${node.id}`}. Click a destination.`,
    "info",
  );
  refreshSelection();
}

function setAsEnd(node) {
  state.selectedNodeId = node.id;
  if (state.startId == null) {
    state.startId = node.id;
    state.endId = null;
    state.path = null;
    showStatus("Start set. Click a destination node.", "info");
  } else if (state.startId !== node.id) {
    state.endId = node.id;
    recomputePath();
  }
  refreshSelection();
}

function swapEnds() {
  if (state.startId == null || state.endId == null) return;
  [state.startId, state.endId] = [state.endId, state.startId];
  recomputePath();
  refreshSelection();
}

function clearSelection() {
  state.selectedNodeId = null;
  state.startId = null;
  state.endId = null;
  state.path = null;
  state.activeRouteId = null;
  refreshAll();
}

/* ------------------------------------------------------------------ */
/* Pointer interaction                                                 */
/* ------------------------------------------------------------------ */

function mousePosition(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function findNearestNode(x, y) {
  if (!state.layers.nodes) return null;
  const p = projection();
  let best = null;
  let bestDistance = 13;
  for (const node of state.graph.nodes) {
    if (!nodeVisible(node)) continue;
    const screen = p.toScreen(node.lat, node.lng);
    const distance = Math.hypot(screen.x - x, screen.y - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = node;
    }
  }
  return best;
}

function showTooltip(node, position) {
  const element = $("tooltip");
  const degree = nodeDegree(state.graph, node.id);
  element.innerHTML = `
    <strong>${node.label || `Node ${node.id}`}</strong>
    <div class="tooltip-muted">${cityName(node.cityId)} · ${KIND_LABELS[node.kind] || "Node"} · degree ${degree}</div>
    <code>${node.lat.toFixed(6)}, ${node.lng.toFixed(6)}</code>`;
  element.hidden = false;
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  let left = position.x + 14;
  let top = position.y + 14;
  if (left + width > state.size.width - 8) left = position.x - width - 14;
  if (top + height > state.size.height - 8) top = position.y - height - 14;
  element.style.left = `${Math.max(6, left)}px`;
  element.style.top = `${Math.max(6, top)}px`;
}

function showTruckTooltip(truck, position) {
  const element = $("tooltip");
  const progress = Math.round((truck.progressM / truck.distanceM) * 100);
  element.innerHTML = `
    <strong>${truck.id}</strong>
    <div class="tooltip-muted">${truck.routeName} · ${truck.status.toLowerCase()}</div>
    <code>${truck.speedKph} km/h · ${progress}% complete</code>`;
  element.hidden = false;
  const width = element.offsetWidth;
  const height = element.offsetHeight;
  let left = position.x + 14;
  let top = position.y + 14;
  if (left + width > state.size.width - 8) left = position.x - width - 14;
  if (top + height > state.size.height - 8) top = position.y - height - 14;
  element.style.left = `${Math.max(6, left)}px`;
  element.style.top = `${Math.max(6, top)}px`;
}

function hideTooltip() {
  $("tooltip").hidden = true;
}

function bindCanvasEvents() {
  canvas.addEventListener("pointerdown", (event) => {
    const position = mousePosition(event);
    canvas.setPointerCapture(event.pointerId);
    state.dragging = {
      id: event.pointerId,
      x: position.x,
      y: position.y,
      moved: false,
    };
    canvas.classList.add("dragging");
  });

  canvas.addEventListener("pointermove", (event) => {
    const position = mousePosition(event);
    if (state.dragging) {
      const dx = position.x - state.dragging.x;
      const dy = position.y - state.dragging.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) state.dragging.moved = true;
      if (state.dragging.moved) {
        const center = geoToWorld(state.view.centerLat, state.view.centerLng, state.view.zoom);
        const movedCenter = worldToGeo(center.x - dx, center.y - dy, state.view.zoom);
        state.view.centerLat = movedCenter.lat;
        state.view.centerLng = movedCenter.lng;
        state.dragging.x = position.x;
        state.dragging.y = position.y;
        hideTooltip();
        requestRender();
      }
      return;
    }
    const truck = findNearestTruck(position.x, position.y);
    const node = truck ? null : findNearestNode(position.x, position.y);
    if (truck) {
      state.hoverNodeId = null;
      showTruckTooltip(truck, position);
    } else if (node) {
      state.hoverNodeId = node.id;
      showTooltip(node, position);
    } else {
      state.hoverNodeId = null;
      hideTooltip();
    }
    requestRender();
  });

  const finishPointer = (event) => {
    if (!state.dragging) return;
    const moved = state.dragging.moved;
    state.dragging = null;
    canvas.classList.remove("dragging");
    if (!moved) {
      const position = mousePosition(event);
      const truck = findNearestTruck(position.x, position.y);
      if (truck) selectTruck(truck.id);
      else handleNodeClick(findNearestNode(position.x, position.y));
    }
  };
  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);

  canvas.addEventListener("pointerleave", () => {
    if (!state.dragging) {
      state.hoverNodeId = null;
      hideTooltip();
      requestRender();
    }
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const position = mousePosition(event);
      const factor = Math.exp(-event.deltaY * 0.0014);
      zoomAt(position.x, position.y, factor);
    },
    { passive: false },
  );

  canvas.addEventListener("dblclick", (event) => {
    const position = mousePosition(event);
    zoomAt(position.x, position.y, 1.7);
  });
}

/* ------------------------------------------------------------------ */
/* Event wiring                                                        */
/* ------------------------------------------------------------------ */

function bindEvents() {
  bindCanvasEvents();

  $("regenerate").addEventListener("click", () => {
    const seed = Number($("seed-input").value);
    if (!Number.isInteger(seed) || seed < 0) {
      showStatus("Seed must be a non-negative integer.", "error");
      return;
    }
    regenerate(seed);
  });
  $("seed-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("regenerate").click();
  });

  $("download-bin").addEventListener("click", () =>
    downloadBytes("network.bin", state.binBytes, "application/octet-stream"),
  );
  $("download-bin-2").addEventListener("click", () =>
    downloadBytes("network.bin", state.binBytes, "application/octet-stream"),
  );
  $("download-json").addEventListener("click", () =>
    downloadBytes("network.json", state.jsonBytes, "application/json"),
  );
  $("download-json-2").addEventListener("click", () =>
    downloadBytes("network.json", state.jsonBytes, "application/json"),
  );

  $("copy-seed").addEventListener("click", () => {
    const lines = [
      `Wayfinder network seed ${state.seed}`,
      `Format: WYFN v1 (little-endian, directed CSR arcs)`,
      `Nodes: ${state.graph.nodes.length}`,
      `Edges: ${state.graph.edges.length}`,
      `Arcs: ${state.graph.meta.counts.arcs}`,
      `Routes: ${state.graph.routes.length}`,
      "",
      ...state.graph.cities.map(
        (city) => `${city.name}: ${city.nodeCount} nodes / ${city.edgeCount} edges`,
      ),
      "",
      "Node coordinates are stored as WGS84 latitude, longitude in decimal degrees.",
    ];
    copyText(lines.join("\n"), "Network summary copied.");
  });

  const jumpToNode = () => {
    const raw = $("node-search").value.trim();
    if (!raw) {
      showStatus("Enter a node ID to jump to.", "error");
      return;
    }
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 0) {
      showStatus("Enter a non-negative node ID.", "error");
      return;
    }
    goToNode(id);
  };
  $("node-search-go").addEventListener("click", jumpToNode);
  $("node-search").addEventListener("keydown", (event) => {
    if (event.key === "Enter") jumpToNode();
  });

  $("zoom-in").addEventListener("click", () => {
    zoomAt(state.size.width / 2, state.size.height / 2, 1.35);
  });
  $("zoom-out").addEventListener("click", () => {
    zoomAt(state.size.width / 2, state.size.height / 2, 1 / 1.35);
  });
  $("fit-view").addEventListener("click", fitToFilter);

  $("simulation-toggle").addEventListener("click", () => {
    state.simulationRunning = !state.simulationRunning;
    state.telemetryDirty = true;
    refreshFleetPanel();
    requestRender();
  });
  $("simulation-reset").addEventListener("click", resetFleet);
  $("simulation-speed").addEventListener("change", (event) => {
    state.simulationSpeed = Number(event.target.value) || 1;
    state.telemetryDirty = true;
    refreshFleetPanel();
  });
  $("fleet-list").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-truck-id]");
    if (button) selectTruck(button.dataset.truckId);
  });

  for (const [key, id] of [
    ["trucks", "layer-trucks"],
    ["liveRoutes", "layer-live-routes"],
    ["network", "layer-network"],
  ]) {
    $(id).addEventListener("change", (event) => {
      state.layers[key] = event.target.checked;
      if (key === "network" && event.target.checked) {
        for (const layer of ["local", "arterial", "highway", "nodes", "labels"]) {
          state.layers[layer] = true;
          $(`layer-${layer}`).checked = true;
        }
      }
      requestRender();
    });
  }

  for (const [key, id] of [
    ["local", "layer-local"],
    ["arterial", "layer-arterial"],
    ["highway", "layer-highway"],
    ["nodes", "layer-nodes"],
    ["labels", "layer-labels"],
  ]) {
    $(id).addEventListener("change", (event) => {
      state.layers[key] = event.target.checked;
      if (event.target.checked) {
        state.layers.network = true;
        $("layer-network").checked = true;
      }
      requestRender();
    });
  }

  $("path-mode").addEventListener("change", (event) => {
    state.pathMode = event.target.value;
    if (state.startId != null && state.endId != null) {
      recomputePath();
      refreshSelection();
    }
  });

  $("inspector").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const node =
      state.selectedNodeId != null
        ? state.graph.nodes[state.selectedNodeId]
        : null;
    if (!node) return;
    if (button.dataset.action === "copy-coords") {
      copyText(
        `${node.lat.toFixed(6)}, ${node.lng.toFixed(6)}`,
        `Copied ${node.lat.toFixed(6)}, ${node.lng.toFixed(6)}`,
      );
    } else if (button.dataset.action === "set-start") {
      setAsStart(node);
    } else if (button.dataset.action === "set-end") {
      setAsEnd(node);
    }
  });

  $("planner").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "clear") clearSelection();
    else if (action === "swap") swapEnds();
    else if (action === "copy-path" && state.path) {
      copyText(
        JSON.stringify(state.path.nodeIds),
        "Path node IDs copied.",
      );
    }
  });

  $("route-list").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-route]");
    if (!button) return;
    const routeId = Number(button.dataset.route);
    if (state.activeRouteId === routeId) {
      state.activeRouteId = null;
      refreshRouteList();
      requestRender();
      return;
    }
    const route = state.graph.routes[routeId];
    if (!route) return;
    enableGraphLayers();
    state.activeRouteId = routeId;
    if (route.cityId === INTERCITY_CITY_ID) {
      state.cityFilter = "all";
    } else if (
      state.cityFilter !== "all" &&
      state.cityFilter !== route.cityId
    ) {
      state.cityFilter = route.cityId;
    }
    const bounds = routeBounds(state.graph, route);
    if (bounds) fitBounds(bounds, 0.12);
    refreshAll();
    showStatus(`Highlighting ${route.name}.`, "success");
  });

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") clearSelection();
  });

  const observer = new ResizeObserver(() => resizeCanvas());
  observer.observe(shell);
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function init() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("compact") === "1") document.body.classList.add("compact-map-mode");
  const requestedSeed = params.has("seed") ? Number(params.get("seed")) : NaN;
  const seed =
    Number.isInteger(requestedSeed) && requestedSeed >= 0
      ? requestedSeed
      : DEFAULT_SEED;

  const graph = generateNetwork(seed);
  const validation = validateNetwork(graph);
  state.graph = graph;
  state.validation = validation;
  state.seed = seed;
  state.binBytes = encodeBinary(graph);
  state.jsonBytes = new TextEncoder().encode(
    `${JSON.stringify(graph, null, 2)}\n`,
  );

  const requestedCity = params.get("city");
  if (requestedCity) {
    const numeric = Number(requestedCity);
    const city = graph.cities.find(
      (candidate) =>
        !candidate.isIntercity &&
        (candidate.id === numeric ||
          candidate.name.toLowerCase() === requestedCity.toLowerCase() ||
          candidate.code.toLowerCase() === requestedCity.toLowerCase()),
    );
    if (city) state.cityFilter = city.id;
  }

  const fromId = params.has("from") ? Number(params.get("from")) : NaN;
  const toId = params.has("to") ? Number(params.get("to")) : NaN;
  if (
    Number.isInteger(fromId) &&
    Number.isInteger(toId) &&
    fromId !== toId &&
    graph.nodes[fromId] &&
    graph.nodes[toId]
  ) {
    state.startId = fromId;
    state.endId = toId;
    state.selectedNodeId = fromId;
    state.path = dijkstra(graph, fromId, toId, state.pathMode);
  }

  $("seed-input").value = String(seed);
  $("path-mode").value = state.pathMode;
  buildCityChips();
  bindEvents();
  resizeCanvas();
  if (state.path) {
    const pathBounds = boundsForNodes(
      state.path.nodeIds.map((id) => graph.nodes[id]),
    );
    if (pathBounds) fitBounds(pathBounds, 0.14);
  }
  refreshAll();
  if (BACKEND_MAP_MODE) {
    document.body.classList.add("backend-map-mode");
    document.title = "Wayfinder Fleet Map · Backend";
    document.querySelector(".brand-title").textContent = "Wayfinder Fleet Map";
    document.querySelector(".brand-sub").textContent = "Backend-managed vehicles · saved trip routes";
    const panelTitles = document.querySelectorAll(".sidebar .panel h2");
    if (panelTitles[0]) panelTitles[0].textContent = "Backend fleet";
    if (panelTitles[1]) panelTitles[1].textContent = "Selected vehicle";
    if (panelTitles[2]) panelTitles[2].textContent = "Fleet activity";
    const legend = document.querySelector(".legend");
    if (legend) legend.innerHTML = '<span><i class="truck-dot truck-moving"></i>On trip</span><span><i class="truck-dot truck-delayed"></i>Stopped</span><span><i class="line line-live-route"></i>Road route when ORS is available</span>';
    window.addEventListener("message", receiveBackendFleet);
    state.backendControlled = true;
    state.simulationRunning = false;
    $("simulation-toggle").disabled = true;
    $("simulation-reset").disabled = true;
    $("simulation-speed").disabled = true;
    $("fleet-live-status").textContent = "WAITING FOR BACKEND";
    $("fleet-subtitle").textContent = "Waiting for saved vehicles and trips from the dashboard";
    $("map-hint").textContent = "Waiting for backend fleet data.";
    setMapStatus("BACKEND MAP", "live");
    refreshFleetPanel();
    showStatus("Waiting for saved backend vehicles and ORS road routes.", "info");
  } else {
    setMapStatus("LOADING MAP", "live");
    showStatus("Loading live map tiles and road routes for the simulated fleet.", "info");
    void loadLiveFleet();
  }
  window.requestAnimationFrame(advanceSimulation);
}

init();
