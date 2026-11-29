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

const state = {
  graph: null,
  validation: null,
  seed: DEFAULT_SEED,
  binBytes: null,
  jsonBytes: null,
  cityFilter: "all",
  layers: {
    local: true,
    arterial: true,
    highway: true,
    nodes: true,
    labels: true,
  },
  selectedNodeId: null,
  hoverNodeId: null,
  startId: null,
  endId: null,
  path: null,
  pathMode: "distance",
  activeRouteId: null,
  view: { centerLat: 19.1, centerLng: 73.3, scale: 800 },
  size: { width: 0, height: 0, dpr: 1 },
  dragging: null,
  fitted: false,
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

function projection() {
  const { width, height } = state.size;
  const { centerLat, centerLng, scale } = state.view;
  const cos = Math.cos(centerLat * DEG);
  const cx = width / 2;
  const cy = height / 2;
  return {
    scale,
    cos,
    toScreen(lat, lng) {
      return {
        x: cx + (lng - centerLng) * cos * scale,
        y: cy - (lat - centerLat) * scale,
      };
    },
    toLatLng(x, y) {
      return {
        lat: centerLat - (y - cy) / scale,
        lng: centerLng + (x - cx) / (cos * scale),
      };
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
  if (state.cityFilter === "all") return boundsForNodes(state.graph.nodes);
  return boundsForNodes(
    state.graph.nodes.filter((node) => node.cityId === state.cityFilter),
  );
}

function fitBounds(bounds, paddingRatio = 0.075) {
  if (!bounds) return;
  const { width, height } = state.size;
  if (width < 2 || height < 2) return;
  const dLat = Math.max(0.002, bounds.maxLat - bounds.minLat);
  const dLng = Math.max(0.002, bounds.maxLng - bounds.minLng);
  const cos = Math.cos(((bounds.minLat + bounds.maxLat) / 2) * DEG);
  const padding = Math.max(24, Math.min(width, height) * paddingRatio);
  const scale = Math.min(
    (width - padding * 2) / (dLng * cos),
    (height - padding * 2) / dLat,
  );
  state.view.scale = clamp(scale, 60, 260000);
  state.view.centerLat = (bounds.minLat + bounds.maxLat) / 2;
  state.view.centerLng = (bounds.minLng + bounds.maxLng) / 2;
  requestRender();
}

function fitToFilter() {
  fitBounds(boundsForFilter());
}

function zoomAt(x, y, factor) {
  const before = projection().toLatLng(x, y);
  state.view.scale = clamp(state.view.scale * factor, 60, 260000);
  const after = projection().toLatLng(x, y);
  state.view.centerLat += before.lat - after.lat;
  state.view.centerLng += before.lng - after.lng;
  requestRender();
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
  ctx.clearRect(0, 0, width, height);
  const p = projection();
  drawLand(p);
  drawEdges(p);
  drawHighlights(p);
  drawNodes(p);
  drawLabels(p);
  drawScaleBar(p);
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
  const scale = clamp(state.view.scale / 1250, 0.62, 3.1);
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
  const scale = clamp(state.view.scale / 1400, 0.7, 2.4);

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

  if (state.view.scale > 950) {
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
  const y = height - 24;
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
  $("city-breakdown").innerHTML = rows.join("");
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
  const params = new URLSearchParams();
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
  state.selectedNodeId = node.id;
  state.view.centerLat = node.lat;
  state.view.centerLng = node.lng;
  state.view.scale = Math.max(state.view.scale, 1600);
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
        const cos = Math.cos(state.view.centerLat * DEG);
        state.view.centerLng -= dx / (state.view.scale * cos);
        state.view.centerLat += dy / state.view.scale;
        state.dragging.x = position.x;
        state.dragging.y = position.y;
        hideTooltip();
        requestRender();
      }
      return;
    }
    const node = findNearestNode(position.x, position.y);
    if (node) {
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
      handleNodeClick(findNearestNode(position.x, position.y));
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

  for (const [key, id] of [
    ["local", "layer-local"],
    ["arterial", "layer-arterial"],
    ["highway", "layer-highway"],
    ["nodes", "layer-nodes"],
    ["labels", "layer-labels"],
  ]) {
    $(id).addEventListener("change", (event) => {
      state.layers[key] = event.target.checked;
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
  showStatus(
    "Synthetic network loaded. Pick a city, inspect nodes, or click two nodes to route.",
    "success",
  );
}

init();
