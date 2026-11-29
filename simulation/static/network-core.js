/*
 * Wayfinder Network Lab — shared core
 *
 * Pure ESM module used by both the browser viewer and the Node generator.
 * It procedurally builds three city road graphs, validates them, runs
 * Dijkstra, and encodes the graph into the WYFN v1 binary format.
 *
 * No DOM APIs are used here.
 */

export const DEFAULT_SEED = 20261129;
export const FORMAT_MAGIC = "WYFN";
export const FORMAT_VERSION = 1;
export const INTERCITY_CITY_ID = 3;
export const NO_ROUTE = 0xffff;
export const NO_CITY = 0xff;

export const NODE_KIND = Object.freeze({
  intersection: 0,
  gateway: 1,
  waypoint: 2,
  depot: 3,
});

export const ROAD_CLASS = Object.freeze({
  local: { code: 0, speed: 30, label: "Local", color: "#4c6484" },
  arterial: { code: 1, speed: 42, label: "Arterial", color: "#38bdf8" },
  highway: { code: 2, speed: 65, label: "Highway", color: "#f59e0b" },
  expressway: { code: 3, speed: 88, label: "Expressway", color: "#fb7185" },
});

export const CITY_COLORS = ["#2dd4bf", "#fbbf24", "#a78bfa", "#94a3b8"];

const DEG = Math.PI / 180;

/* ------------------------------------------------------------------ */
/* Raw city geometry                                                   */
/* ------------------------------------------------------------------ */

const RAW_CITIES = [
  {
    id: 0,
    code: "BOM",
    name: "Mumbai",
    targetNodes: 320,
    center: { lat: 19.076, lng: 72.8777 },
    bounds: { minLat: 18.88, maxLat: 19.31, minLng: 72.77, maxLng: 73.06 },
    polygon: [
      [19.3, 72.83], [19.3, 72.9], [19.28, 72.95], [19.2, 73.0],
      [19.12, 72.99], [19.05, 72.95], [18.99, 72.93], [18.93, 72.88],
      [18.89, 72.84], [18.9, 72.81], [18.95, 72.8], [19.02, 72.79],
      [19.1, 72.8], [19.2, 72.81], [19.26, 72.82],
    ],
    waterPolys: [
      [
        [19.3, 72.9], [19.3, 73.04], [19.22, 73.06], [19.12, 73.05],
        [19.02, 73.0], [18.93, 72.95], [18.93, 72.88], [18.99, 72.93],
        [19.05, 72.95], [19.12, 72.99], [19.2, 73.0], [19.28, 72.95],
      ],
    ],
    rivers: [],
    bridges: [
      [19.05, 72.95], [19.12, 72.99], [19.2, 73.0], [19.28, 72.95],
    ],
    corridors: [
      {
        name: "Western Express Highway",
        roadClass: "expressway",
        speed: 55,
        points: [
          [19.02, 72.84], [19.07, 72.845], [19.12, 72.85],
          [19.18, 72.855], [19.23, 72.86], [19.28, 72.865],
        ],
      },
      {
        name: "Eastern Express Highway",
        roadClass: "expressway",
        speed: 55,
        points: [
          [19.0, 72.9], [19.05, 72.915], [19.1, 72.935], [19.15, 72.945],
          [19.2, 72.95], [19.25, 72.945], [19.28, 72.94],
        ],
      },
      {
        name: "LBS Marg",
        roadClass: "arterial",
        speed: 40,
        points: [
          [19.04, 72.88], [19.09, 72.9], [19.14, 72.92],
          [19.19, 72.935], [19.24, 72.93],
        ],
      },
      {
        name: "Sion–Panvel Link",
        roadClass: "highway",
        speed: 65,
        points: [
          [19.04, 72.9], [19.02, 72.92], [19.0, 72.94], [18.97, 72.95],
        ],
      },
      {
        name: "Coastal Road",
        roadClass: "arterial",
        speed: 45,
        points: [
          [18.93, 72.83], [18.97, 72.82], [19.02, 72.82],
          [19.07, 72.825], [19.12, 72.83],
        ],
      },
      {
        name: "Andheri–Kurla Link",
        roadClass: "arterial",
        speed: 40,
        points: [[19.12, 72.85], [19.12, 72.89], [19.11, 72.93]],
      },
      {
        name: "SV Road",
        roadClass: "arterial",
        speed: 35,
        points: [
          [19.0, 72.835], [19.05, 72.84], [19.1, 72.845],
          [19.16, 72.85], [19.22, 72.855],
        ],
      },
    ],
    ring: null,
    gateways: [
      { name: "Mumbai–Pune Gateway", lat: 18.95, lng: 72.945 },
      { name: "Mumbai–Nashik Gateway", lat: 19.285, lng: 72.945 },
    ],
  },
  {
    id: 1,
    code: "PNQ",
    name: "Pune",
    targetNodes: 260,
    center: { lat: 18.5204, lng: 73.8567 },
    bounds: { minLat: 18.38, maxLat: 18.68, minLng: 73.69, maxLng: 73.99 },
    polygon: [
      [18.66, 73.75], [18.67, 73.85], [18.63, 73.93], [18.56, 73.97],
      [18.47, 73.96], [18.4, 73.9], [18.39, 73.8], [18.44, 73.73],
      [18.53, 73.7], [18.61, 73.72],
    ],
    waterPolys: [],
    rivers: [
      {
        name: "Mula-Mutha",
        width: 0.0016,
        points: [
          [18.55, 73.72], [18.54, 73.77], [18.53, 73.81], [18.52, 73.85],
          [18.51, 73.89], [18.49, 73.93], [18.47, 73.96],
        ],
      },
    ],
    bridges: [
      [18.54, 73.78], [18.53, 73.82], [18.52, 73.86],
      [18.5, 73.9], [18.48, 73.94],
    ],
    corridors: [
      {
        name: "Mumbai–Bengaluru Highway",
        roadClass: "highway",
        speed: 70,
        points: [
          [18.645, 73.74], [18.61, 73.77], [18.57, 73.79], [18.53, 73.82],
          [18.5, 73.85], [18.47, 73.89], [18.43, 73.93], [18.41, 73.96],
        ],
      },
      {
        name: "Karve Road",
        roadClass: "arterial",
        speed: 40,
        points: [[18.49, 73.79], [18.5, 73.82], [18.51, 73.85], [18.52, 73.87]],
      },
      {
        name: "Nagar Road",
        roadClass: "arterial",
        speed: 45,
        points: [[18.53, 73.87], [18.55, 73.91], [18.57, 73.95]],
      },
      {
        name: "Sinhagad Road",
        roadClass: "arterial",
        speed: 38,
        points: [[18.49, 73.82], [18.46, 73.8], [18.43, 73.77]],
      },
      {
        name: "Solapur Road",
        roadClass: "highway",
        speed: 60,
        points: [[18.53, 73.88], [18.51, 73.92], [18.49, 73.96]],
      },
      {
        name: "Hinjewadi Link",
        roadClass: "arterial",
        speed: 45,
        points: [[18.52, 73.8], [18.56, 73.76], [18.6, 73.73]],
      },
    ],
    ring: {
      name: "Pune Ring Road",
      radiusLat: 0.095,
      radiusLng: 0.105,
      points: 18,
      rotation: 0.3,
      roadClass: "expressway",
      speed: 70,
    },
    gateways: [
      { name: "Pune–Mumbai Gateway", lat: 18.645, lng: 73.74 },
      { name: "Pune–Nashik Gateway", lat: 18.67, lng: 73.83 },
      { name: "Pune–Solapur Gateway", lat: 18.41, lng: 73.955 },
    ],
  },
  {
    id: 2,
    code: "ISK",
    name: "Nashik",
    targetNodes: 200,
    center: { lat: 19.9975, lng: 73.7898 },
    bounds: { minLat: 19.88, maxLat: 20.09, minLng: 73.7, maxLng: 73.9 },
    polygon: [
      [20.08, 73.75], [20.08, 73.83], [20.04, 73.88], [19.98, 73.89],
      [19.92, 73.86], [19.89, 73.8], [19.91, 73.74], [19.97, 73.71],
      [20.04, 73.72],
    ],
    waterPolys: [],
    rivers: [
      {
        name: "Godavari",
        width: 0.0014,
        points: [
          [20.0, 73.72], [20.0, 73.76], [19.99, 73.8],
          [20.0, 73.84], [20.01, 73.88],
        ],
      },
    ],
    bridges: [
      [19.99, 73.74], [20.0, 73.78], [20.0, 73.82], [20.0, 73.86],
    ],
    corridors: [
      {
        name: "Mumbai–Agra Highway",
        roadClass: "highway",
        speed: 70,
        points: [
          [20.04, 73.73], [20.02, 73.76], [20.0, 73.79],
          [19.98, 73.83], [19.96, 73.87],
        ],
      },
      {
        name: "Nashik–Pune Road",
        roadClass: "highway",
        speed: 60,
        points: [[19.99, 73.8], [19.95, 73.81], [19.91, 73.82], [19.89, 73.82]],
      },
      {
        name: "Gangapur Road",
        roadClass: "arterial",
        speed: 40,
        points: [[20.0, 73.79], [20.03, 73.77], [20.06, 73.75]],
      },
      {
        name: "Trimbak Road",
        roadClass: "arterial",
        speed: 38,
        points: [[19.99, 73.78], [19.98, 73.75], [19.98, 73.72]],
      },
      {
        name: "Aurangabad Road",
        roadClass: "arterial",
        speed: 50,
        points: [[20.0, 73.83], [20.0, 73.86], [20.0, 73.88]],
      },
    ],
    ring: {
      name: "Nashik Ring Road",
      radiusLat: 0.055,
      radiusLng: 0.06,
      points: 14,
      rotation: 0.1,
      roadClass: "arterial",
      speed: 45,
    },
    gateways: [
      { name: "Nashik–Mumbai Gateway", lat: 19.905, lng: 73.74 },
      { name: "Nashik–Pune Gateway", lat: 19.89, lng: 73.82 },
      { name: "Nashik–Aurangabad Gateway", lat: 20.07, lng: 73.875 },
    ],
  },
];

const RAW_INTERCITY = [
  {
    name: "Mumbai–Pune Expressway",
    fromCity: 0,
    fromGateway: "Mumbai–Pune Gateway",
    toCity: 1,
    toGateway: "Pune–Mumbai Gateway",
    roadClass: "expressway",
    speed: 90,
    points: [
      [18.95, 72.945], [18.88, 73.05], [18.8, 73.18], [18.75, 73.32],
      [18.71, 73.48], [18.67, 73.62], [18.645, 73.74],
    ],
  },
  {
    name: "Mumbai–Nashik Highway (NH-3)",
    fromCity: 0,
    fromGateway: "Mumbai–Nashik Gateway",
    toCity: 2,
    toGateway: "Nashik–Mumbai Gateway",
    roadClass: "highway",
    speed: 70,
    points: [
      [19.285, 72.945], [19.36, 73.06], [19.46, 73.18], [19.56, 73.32],
      [19.66, 73.47], [19.76, 73.6], [19.85, 73.7], [19.905, 73.74],
    ],
  },
  {
    name: "Pune–Nashik Highway (NH-60)",
    fromCity: 1,
    fromGateway: "Pune–Nashik Gateway",
    toCity: 2,
    toGateway: "Nashik–Pune Gateway",
    roadClass: "highway",
    speed: 65,
    points: [
      [18.67, 73.83], [18.8, 73.9], [18.95, 73.98], [19.1, 74.05],
      [19.25, 74.1], [19.4, 74.15], [19.55, 74.15], [19.7, 74.05],
      [19.82, 73.95], [19.89, 73.82],
    ],
  },
];

function toPoint(value) {
  if (Array.isArray(value)) return { lat: value[0], lng: value[1] };
  return { lat: value.lat, lng: value.lng };
}

function toPoints(values) {
  return (values || []).map(toPoint);
}

export const CITY_DEFS = RAW_CITIES.map((city) => ({
  ...city,
  polygon: toPoints(city.polygon),
  waterPolys: (city.waterPolys || []).map(toPoints),
  rivers: (city.rivers || []).map((river) => ({
    ...river,
    points: toPoints(river.points),
  })),
  bridges: toPoints(city.bridges),
  corridors: city.corridors.map((corridor) => ({
    ...corridor,
    points: toPoints(corridor.points),
  })),
  gateways: city.gateways.map((gateway) => ({ ...gateway })),
}));

export const INTERCITY_DEFS = RAW_INTERCITY.map((route) => ({
  ...route,
  points: toPoints(route.points),
}));

/* ------------------------------------------------------------------ */
/* Math and geometry helpers                                           */
/* ------------------------------------------------------------------ */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const r = 6371008.8;
  const p1 = lat1 * DEG;
  const p2 = lat2 * DEG;
  const dp = (lat2 - lat1) * DEG;
  const dl = (lng2 - lng1) * DEG;
  const a =
    Math.sin(dp / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}

function distanceDeg(a, b) {
  const dLat = a.lat - b.lat;
  const dLng = (a.lng - b.lng) * Math.cos(((a.lat + b.lat) / 2) * DEG);
  return Math.hypot(dLat, dLng);
}

function pointInPolygon(lat, lng, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const yi = polygon[i].lat;
    const xi = polygon[i].lng;
    const yj = polygon[j].lat;
    const xj = polygon[j].lng;
    if (
      (yi > lat) !== (yj > lat) &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function distPointSegmentDeg(p, a, b) {
  const cos = Math.cos(p.lat * DEG);
  const px = p.lng * cos;
  const py = p.lat;
  const ax = a.lng * cos;
  const ay = a.lat;
  const bx = b.lng * cos;
  const by = b.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distanceToPolyline(p, points) {
  let best = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    best = Math.min(best, distPointSegmentDeg(p, points[i], points[i + 1]));
  }
  return best;
}

function polygonArea(polygon) {
  let area = 0;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    area += polygon[j].lng * polygon[i].lat - polygon[i].lng * polygon[j].lat;
  }
  return Math.abs(area / 2);
}

function isWater(def, lat, lng) {
  for (const poly of def.waterPolys || []) {
    if (pointInPolygon(lat, lng, poly)) return true;
  }
  const p = { lat, lng };
  for (const river of def.rivers || []) {
    if (distanceToPolyline(p, river.points) < river.width) return true;
  }
  return false;
}

function segmentCrossesWater(def, a, b, steps = 32) {
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const lat = a.lat + (b.lat - a.lat) * t;
    const lng = a.lng + (b.lng - a.lng) * t;
    if (isWater(def, lat, lng)) return true;
  }
  return false;
}

function nearBridge(def, a, b, radius = 0.009) {
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  return (def.bridges || []).some(
    (bridge) => distanceDeg(mid, { lat: bridge.lat, lng: bridge.lng }) < radius,
  );
}

function insideBounds(bounds, lat, lng, margin = 0) {
  return (
    lat >= bounds.minLat - margin &&
    lat <= bounds.maxLat + margin &&
    lng >= bounds.minLng - margin &&
    lng <= bounds.maxLng + margin
  );
}

function nearestNode(list, lat, lng, maxDistance) {
  let best = null;
  let bestDistance = maxDistance;
  for (const node of list) {
    const d = distanceDeg(node, { lat, lng });
    if (d <= bestDistance) {
      bestDistance = d;
      best = node;
    }
  }
  return best;
}

function samplePolyline(points, spacing, closed = false) {
  if (points.length === 0) return [];
  const source = closed ? [...points, points[0]] : points;
  const result = [source[0]];
  for (let i = 0; i < source.length - 1; i++) {
    const a = source[i];
    const b = source[i + 1];
    const length = distanceDeg(a, b);
    const steps = Math.max(1, Math.ceil(length / spacing));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const point = {
        lat: a.lat + (b.lat - a.lat) * t,
        lng: a.lng + (b.lng - a.lng) * t,
      };
      if (distanceDeg(result[result.length - 1], point) > spacing * 0.08) {
        result.push(point);
      }
    }
  }
  return result;
}

function ringPoints(ring, center) {
  const points = [];
  for (let i = 0; i < ring.points; i++) {
    const angle = (i / ring.points) * Math.PI * 2 + (ring.rotation || 0);
    const wobble = 1 + 0.07 * Math.sin(3 * angle + 1.7);
    points.push({
      lat: center.lat + ring.radiusLat * wobble * Math.sin(angle),
      lng: center.lng + ring.radiusLng * wobble * Math.cos(angle),
    });
  }
  return points;
}

/* ------------------------------------------------------------------ */
/* Generation                                                          */
/* ------------------------------------------------------------------ */

export function generateNetwork(seed = DEFAULT_SEED) {
  const rng = mulberry32(seed >>> 0);
  const nodes = [];
  const edges = [];
  const routes = [];
  const edgeKeys = new Map();

  function addNode(lat, lng, kind, cityId, label) {
    const node = {
      id: nodes.length,
      cityId,
      lat: Number(lat.toFixed(7)),
      lng: Number(lng.toFixed(7)),
      kind,
      label: label || null,
    };
    nodes.push(node);
    return node;
  }

  function addEdge(from, to, options = {}) {
    if (!from || !to || from.id === to.id) return null;
    const key = from.id < to.id ? `${from.id}:${to.id}` : `${to.id}:${from.id}`;
    const existing = edgeKeys.get(key);
    if (existing) {
      if (options.routeId != null) existing.routeId = options.routeId;
      if (
        options.roadClass &&
        ROAD_CLASS[options.roadClass].code > ROAD_CLASS[existing.roadClass].code
      ) {
        existing.roadClass = options.roadClass;
        existing.speedKph = options.speed ?? ROAD_CLASS[options.roadClass].speed;
        existing.travelTimeS =
          existing.distanceM / ((existing.speedKph * 1000) / 3600);
      }
      return existing;
    }
    const distanceM = haversineMeters(from.lat, from.lng, to.lat, to.lng);
    if (distanceM < 1) return null;
    const roadClass = options.roadClass || "local";
    const speedKph = options.speed ?? ROAD_CLASS[roadClass].speed;
    const edge = {
      id: edges.length,
      cityId: options.cityId ?? from.cityId,
      from: from.id,
      to: to.id,
      distanceM,
      speedKph,
      roadClass,
      oneway: !!options.oneway,
      routeId: options.routeId ?? null,
      bridge: !!options.bridge,
      travelTimeS: distanceM / ((speedKph * 1000) / 3600),
    };
    edges.push(edge);
    edgeKeys.set(key, edge);
    return edge;
  }

  function createRoute(name, cityId, roadClass, speedKph) {
    const route = {
      id: routes.length,
      name,
      cityId,
      roadClass,
      speedKph,
      distanceM: 0,
      edgeIds: [],
    };
    routes.push(route);
    return route;
  }

  function componentsFor(cityNodes, cityId) {
    const adjacency = new Map(cityNodes.map((node) => [node.id, []]));
    for (const edge of edges) {
      if (edge.cityId !== cityId) continue;
      if (!adjacency.has(edge.from) || !adjacency.has(edge.to)) continue;
      adjacency.get(edge.from).push(edge.to);
      adjacency.get(edge.to).push(edge.from);
    }
    const seen = new Set();
    const components = [];
    for (const node of cityNodes) {
      if (seen.has(node.id)) continue;
      const stack = [node.id];
      const component = [];
      seen.add(node.id);
      while (stack.length) {
        const id = stack.pop();
        component.push(id);
        for (const next of adjacency.get(id) || []) {
          if (!seen.has(next)) {
            seen.add(next);
            stack.push(next);
          }
        }
      }
      components.push(component);
    }
    components.sort((a, b) => b.length - a.length);
    return components;
  }

  function repairConnectivity(cityNodes, def, spacing) {
    let components = componentsFor(cityNodes, def.id);
    let guard = 0;
    while (components.length > 1 && guard++ < 40) {
      const main = components[0];
      const mainSet = new Set(main);
      let best = null;
      for (const component of components.slice(1)) {
        for (const aId of component) {
          const a = nodes[aId];
          for (const bId of mainSet) {
            const b = nodes[bId];
            const d = distanceDeg(a, b);
            if (!best || d < best.d) best = { a, b, d };
          }
        }
      }
      if (!best) break;
      const crosses = segmentCrossesWater(def, best.a, best.b);
      addEdge(best.a, best.b, {
        cityId: def.id,
        roadClass: "arterial",
        speed: 40,
        bridge: crosses,
      });
      components = componentsFor(cityNodes, def.id);
    }
  }

  function addCity(def) {
    const cityId = def.id;
    const cityNodes = [];
    const cosLat = Math.cos(def.center.lat * DEG);
    const area = polygonArea(def.polygon) * cosLat;
    const spacing = Math.max(
      0.006,
      Math.min(0.03, Math.sqrt(area / def.targetNodes)),
    );

    /* 1. jittered grid */
    const stepLat = spacing;
    const stepLng = spacing / cosLat;
    for (let lat = def.bounds.minLat; lat <= def.bounds.maxLat; lat += stepLat) {
      for (let lng = def.bounds.minLng; lng <= def.bounds.maxLng; lng += stepLng) {
        if (cityNodes.length >= def.targetNodes * 1.2) break;
        const jLat = lat + (rng() - 0.5) * stepLat * 0.72;
        const jLng = lng + (rng() - 0.5) * stepLng * 0.72;
        if (!pointInPolygon(jLat, jLng, def.polygon)) continue;
        if (isWater(def, jLat, jLng)) continue;
        if (rng() > 0.93) continue;
        if (nearestNode(cityNodes, jLat, jLng, spacing * 0.48)) continue;
        cityNodes.push(addNode(jLat, jLng, NODE_KIND.intersection, cityId));
      }
    }

    /* 2. top up to target with random interior points */
    let guard = 0;
    while (cityNodes.length < def.targetNodes && guard++ < def.targetNodes * 40) {
      const lat = def.bounds.minLat + rng() * (def.bounds.maxLat - def.bounds.minLat);
      const lng = def.bounds.minLng + rng() * (def.bounds.maxLng - def.bounds.minLng);
      if (!pointInPolygon(lat, lng, def.polygon)) continue;
      if (isWater(def, lat, lng)) continue;
      if (nearestNode(cityNodes, lat, lng, spacing * 0.52)) continue;
      cityNodes.push(addNode(lat, lng, NODE_KIND.intersection, cityId));
    }

    /* 3. labelled centre */
    const centre = nearestNode(
      cityNodes,
      def.center.lat,
      def.center.lng,
      spacing * 0.9,
    );
    if (centre) {
      centre.label = `${def.name} Centre`;
    } else {
      const node = addNode(
        def.center.lat,
        def.center.lng,
        NODE_KIND.depot,
        cityId,
        `${def.name} Centre`,
      );
      cityNodes.push(node);
      const nearest = [...cityNodes]
        .filter((candidate) => candidate !== node)
        .sort((a, b) => distanceDeg(a, node) - distanceDeg(b, node))
        .slice(0, 2);
      for (const other of nearest) {
        addEdge(node, other, { cityId, roadClass: "arterial", speed: 40 });
      }
    }

    /* 4. gateways */
    for (const gateway of def.gateways) {
      let node = nearestNode(cityNodes, gateway.lat, gateway.lng, spacing * 0.8);
      if (node) {
        node.kind = NODE_KIND.gateway;
        node.label = gateway.name;
      } else {
        node = addNode(
          gateway.lat,
          gateway.lng,
          NODE_KIND.gateway,
          cityId,
          gateway.name,
        );
        cityNodes.push(node);
      }
      const nearest = [...cityNodes]
        .filter((candidate) => candidate !== node)
        .sort((a, b) => distanceDeg(a, node) - distanceDeg(b, node))
        .slice(0, 2);
      for (const other of nearest) {
        const crosses = segmentCrossesWater(def, node, other);
        addEdge(node, other, {
          cityId,
          roadClass: "arterial",
          speed: 40,
          bridge: crosses,
        });
      }
    }

    /* 5. named corridors */
    for (const corridor of def.corridors) {
      const route = createRoute(
        corridor.name,
        cityId,
        corridor.roadClass,
        corridor.speed,
      );
      const samples = samplePolyline(corridor.points, spacing * 0.72);
      let previous = null;
      for (const sample of samples) {
        if (!insideBounds(def.bounds, sample.lat, sample.lng, 0.025)) {
          previous = null;
          continue;
        }
        let node = nearestNode(cityNodes, sample.lat, sample.lng, spacing * 0.5);
        if (!node) {
          node = addNode(
            sample.lat,
            sample.lng,
            NODE_KIND.intersection,
            cityId,
          );
          cityNodes.push(node);
        }
        if (previous && previous.id !== node.id) {
          addEdge(previous, node, {
            cityId,
            roadClass: corridor.roadClass,
            speed: corridor.speed,
            routeId: route.id,
            bridge: segmentCrossesWater(def, previous, node),
          });
        }
        previous = node;
      }
    }

    /* 6. ring road */
    if (def.ring) {
      const ring = def.ring;
      const route = createRoute(
        ring.name,
        cityId,
        ring.roadClass,
        ring.speed,
      );
      const points = ringPoints(ring, def.center);
      const samples = samplePolyline(points, spacing * 0.78, true);
      let previous = null;
      for (const sample of samples) {
        if (!insideBounds(def.bounds, sample.lat, sample.lng, 0.02)) {
          previous = null;
          continue;
        }
        let node = nearestNode(cityNodes, sample.lat, sample.lng, spacing * 0.52);
        if (!node) {
          node = addNode(
            sample.lat,
            sample.lng,
            NODE_KIND.intersection,
            cityId,
          );
          cityNodes.push(node);
        }
        if (previous && previous.id !== node.id) {
          addEdge(previous, node, {
            cityId,
            roadClass: ring.roadClass,
            speed: ring.speed,
            routeId: route.id,
            bridge: segmentCrossesWater(def, previous, node),
          });
        }
        previous = node;
      }
    }

    /* 7. local street mesh: nearest node in each of 8 sectors, keep 4 */
    const sectorCount = 8;
    const maxLocal = spacing * 1.85;
    for (const node of cityNodes) {
      const best = new Array(sectorCount).fill(null);
      for (const other of cityNodes) {
        if (other.id === node.id) continue;
        const d = distanceDeg(node, other);
        if (d > maxLocal) continue;
        const angle = Math.atan2(
          other.lat - node.lat,
          (other.lng - node.lng) * cosLat,
        );
        let sector = Math.floor(
          ((angle + Math.PI) / (2 * Math.PI)) * sectorCount,
        );
        sector = ((sector % sectorCount) + sectorCount) % sectorCount;
        if (!best[sector] || d < best[sector].d) best[sector] = { other, d };
      }
      const picks = best
        .filter(Boolean)
        .sort((a, b) => a.d - b.d)
        .slice(0, 4);
      for (const pick of picks) {
        const crosses = segmentCrossesWater(def, node, pick.other);
        if (crosses && !nearBridge(def, node, pick.other)) continue;
        addEdge(node, pick.other, {
          cityId,
          roadClass: "local",
          speed: 26 + rng() * 10,
          bridge: crosses,
        });
      }
    }

    /* 8. random shortcuts for irregular blocks */
    for (const node of cityNodes) {
      if (rng() > 0.18) continue;
      const other = cityNodes[Math.floor(rng() * cityNodes.length)];
      if (!other || other.id === node.id) continue;
      if (distanceDeg(node, other) > spacing * 2.2) continue;
      const crosses = segmentCrossesWater(def, node, other);
      if (crosses && !nearBridge(def, node, other)) continue;
      addEdge(node, other, {
        cityId,
        roadClass: "local",
        speed: 26 + rng() * 10,
        bridge: crosses,
      });
    }

    /* 9. cul-de-sacs and spurs */
    for (const node of [...cityNodes]) {
      if (rng() > 0.07) continue;
      const angle = rng() * Math.PI * 2;
      const length = spacing * (0.42 + rng() * 0.45);
      const lat = node.lat + Math.sin(angle) * length;
      const lng = node.lng + (Math.cos(angle) * length) / cosLat;
      if (!pointInPolygon(lat, lng, def.polygon)) continue;
      if (isWater(def, lat, lng)) continue;
      if (nearestNode(cityNodes, lat, lng, spacing * 0.3)) continue;
      const spur = addNode(lat, lng, NODE_KIND.intersection, cityId);
      cityNodes.push(spur);
      addEdge(node, spur, {
        cityId,
        roadClass: "local",
        speed: 25 + rng() * 8,
      });
    }

    /* 10. connectivity repair */
    repairConnectivity(cityNodes, def, spacing);

    return { cityNodes, spacing };
  }

  const cityResults = [];
  for (const def of CITY_DEFS) {
    const firstNode = nodes.length;
    const { cityNodes, spacing } = addCity(def);
    cityResults.push({ def, cityNodes, spacing, firstNode });
  }

  /* Inter-city highway chains */
  const gatewayByName = new Map();
  for (const node of nodes) {
    if (node.label && node.kind === NODE_KIND.gateway) {
      gatewayByName.set(node.label, node);
    }
  }

  const intercityStart = nodes.length;
  for (const def of INTERCITY_DEFS) {
    const from = gatewayByName.get(def.fromGateway);
    const to = gatewayByName.get(def.toGateway);
    if (!from || !to) {
      throw new Error(
        `Inter-city gateway missing: ${def.fromGateway} / ${def.toGateway}`,
      );
    }
    const route = createRoute(
      def.name,
      INTERCITY_CITY_ID,
      def.roadClass,
      def.speed,
    );
    const samples = samplePolyline(def.points, 0.032);
    const chain = [from];
    for (const sample of samples) {
      if (distanceDeg(sample, from) < 0.018) continue;
      if (distanceDeg(sample, to) < 0.018) continue;
      let node = nearestNode(
        nodes.slice(intercityStart),
        sample.lat,
        sample.lng,
        0.012,
      );
      if (!node) {
        node = addNode(
          sample.lat,
          sample.lng,
          NODE_KIND.waypoint,
          INTERCITY_CITY_ID,
          null,
        );
      }
      if (chain[chain.length - 1].id !== node.id) chain.push(node);
    }
    if (chain[chain.length - 1].id !== to.id) chain.push(to);
    for (let i = 0; i < chain.length - 1; i++) {
      addEdge(chain[i], chain[i + 1], {
        cityId: INTERCITY_CITY_ID,
        roadClass: def.roadClass,
        speed: def.speed,
        routeId: route.id,
      });
    }
  }

  /* Attach route edge lists and drop unused routes */
  for (const edge of edges) {
    if (edge.routeId == null) continue;
    const route = routes[edge.routeId];
    if (route) {
      route.edgeIds.push(edge.id);
      route.distanceM += edge.distanceM;
    }
  }
  const usedRoutes = routes.filter((route) => route.edgeIds.length > 0);
  const routeRemap = new Map();
  usedRoutes.forEach((route, index) => {
    routeRemap.set(route.id, index);
    route.id = index;
  });
  for (const edge of edges) {
    if (edge.routeId == null) continue;
    edge.routeId = routeRemap.has(edge.routeId)
      ? routeRemap.get(edge.routeId)
      : null;
  }
  routes.length = 0;
  routes.push(...usedRoutes);

  /* City metadata */
  const cities = CITY_DEFS.map((def, index) => {
    const result = cityResults[index];
    const cityNodeList = nodes.filter((node) => node.cityId === def.id);
    const cityEdgeList = edges.filter((edge) => edge.cityId === def.id);
    return {
      id: def.id,
      code: def.code,
      name: def.name,
      isIntercity: false,
      center: def.center,
      bounds: def.bounds,
      polygon: def.polygon,
      waterPolys: def.waterPolys,
      rivers: def.rivers,
      bridges: def.bridges,
      gateways: def.gateways,
      nodeCount: cityNodeList.length,
      edgeCount: cityEdgeList.length,
      routeIds: routes
        .filter((route) => route.cityId === def.id)
        .map((route) => route.id),
    };
  });

  const intercityNodes = nodes.filter(
    (node) => node.cityId === INTERCITY_CITY_ID,
  );
  const intercityEdges = edges.filter(
    (edge) => edge.cityId === INTERCITY_CITY_ID,
  );
  const intercityBounds =
    intercityNodes.length > 0
      ? {
          minLat: Math.min(...intercityNodes.map((node) => node.lat)),
          maxLat: Math.max(...intercityNodes.map((node) => node.lat)),
          minLng: Math.min(...intercityNodes.map((node) => node.lng)),
          maxLng: Math.max(...intercityNodes.map((node) => node.lng)),
        }
      : { minLat: 0, maxLat: 0, minLng: 0, maxLng: 0 };
  cities.push({
    id: INTERCITY_CITY_ID,
    code: "INT",
    name: "Intercity",
    isIntercity: true,
    center: {
      lat: (intercityBounds.minLat + intercityBounds.maxLat) / 2,
      lng: (intercityBounds.minLng + intercityBounds.maxLng) / 2,
    },
    bounds: intercityBounds,
    polygon: [],
    waterPolys: [],
    rivers: [],
    bridges: [],
    gateways: [],
    nodeCount: intercityNodes.length,
    edgeCount: intercityEdges.length,
    routeIds: routes
      .filter((route) => route.cityId === INTERCITY_CITY_ID)
      .map((route) => route.id),
  });

  const arcCount = edges.reduce(
    (total, edge) => total + (edge.oneway ? 1 : 2),
    0,
  );

  return {
    meta: {
      format: "wayfinder-network",
      version: FORMAT_VERSION,
      seed: seed >>> 0,
      crs: "WGS84",
      synthetic: true,
      generatedAt: new Date().toISOString(),
      counts: {
        cities: cities.length,
        routes: routes.length,
        nodes: nodes.length,
        edges: edges.length,
        arcs: arcCount,
      },
    },
    cities,
    routes,
    nodes,
    edges,
  };
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export function validateNetwork(graph) {
  const errors = [];
  const warnings = [];
  const nodeCount = graph.nodes.length;
  const edgeCount = graph.edges.length;

  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return { ok: false, errors: ["Graph is missing nodes or edges"], warnings };
  }

  graph.nodes.forEach((node, index) => {
    if (node.id !== index) errors.push(`Node ${index} has id ${node.id}`);
    if (!Number.isFinite(node.lat) || !Number.isFinite(node.lng)) {
      errors.push(`Node ${index} has invalid coordinates`);
    }
    if (node.cityId < 0 || node.cityId > INTERCITY_CITY_ID) {
      errors.push(`Node ${index} has invalid city id ${node.cityId}`);
    }
  });

  const seenEdges = new Set();
  graph.edges.forEach((edge, index) => {
    if (edge.id !== index) errors.push(`Edge ${index} has id ${edge.id}`);
    if (edge.from === edge.to) errors.push(`Edge ${index} is a self loop`);
    if (!graph.nodes[edge.from] || !graph.nodes[edge.to]) {
      errors.push(`Edge ${index} references a missing node`);
      return;
    }
    if (!(edge.distanceM > 0)) errors.push(`Edge ${index} has no distance`);
    if (!(edge.speedKph > 0)) errors.push(`Edge ${index} has no speed`);
    const key =
      edge.from < edge.to ? `${edge.from}:${edge.to}` : `${edge.to}:${edge.from}`;
    if (seenEdges.has(key)) errors.push(`Edge ${index} duplicates ${key}`);
    seenEdges.add(key);
  });

  const adjacency = Array.from({ length: nodeCount }, () => []);
  for (const edge of graph.edges) {
    adjacency[edge.from].push(edge.to);
    adjacency[edge.to].push(edge.from);
  }

  const degree = adjacency.map((list) => list.length);
  const isolated = degree
    .map((value, index) => (value === 0 ? index : -1))
    .filter((index) => index >= 0);
  if (isolated.length) {
    errors.push(`${isolated.length} isolated node(s): ${isolated.slice(0, 8)}`);
  }

  function componentCount(nodeIds) {
    const allowed = new Set(nodeIds);
    const seen = new Set();
    let count = 0;
    for (const start of nodeIds) {
      if (seen.has(start)) continue;
      count++;
      const stack = [start];
      seen.add(start);
      while (stack.length) {
        const id = stack.pop();
        for (const next of adjacency[id]) {
          if (allowed.has(next) && !seen.has(next)) {
            seen.add(next);
            stack.push(next);
          }
        }
      }
    }
    return count;
  }

  const globalComponents = componentCount(graph.nodes.map((node) => node.id));
  if (globalComponents !== 1) {
    errors.push(`Graph has ${globalComponents} connected components`);
  }

  for (const city of graph.cities) {
    if (city.isIntercity) continue;
    const ids = graph.nodes
      .filter((node) => node.cityId === city.id)
      .map((node) => node.id);
    if (!ids.length) {
      errors.push(`City ${city.name} has no nodes`);
      continue;
    }
    const components = componentCount(ids);
    if (components !== 1) {
      errors.push(`City ${city.name} has ${components} components`);
    }
    const def = CITY_DEFS[city.id];
    for (const id of ids) {
      const node = graph.nodes[id];
      if (!insideBounds(def.bounds, node.lat, node.lng, 0.05)) {
        errors.push(
          `Node ${id} (${city.name}) is outside the city bounds: ${node.lat},${node.lng}`,
        );
      }
    }
  }

  for (const route of graph.routes) {
    if (!route.edgeIds.length) warnings.push(`Route ${route.name} is empty`);
    for (const edgeId of route.edgeIds) {
      const edge = graph.edges[edgeId];
      if (!edge) {
        errors.push(`Route ${route.name} references missing edge ${edgeId}`);
      } else if (edge.routeId !== route.id) {
        errors.push(`Edge ${edgeId} is not tagged with route ${route.id}`);
      }
    }
  }

  const totalMeters = graph.edges.reduce((sum, edge) => sum + edge.distanceM, 0);
  const totalDegree = degree.reduce((sum, value) => sum + value, 0);
  const stats = {
    nodes: nodeCount,
    edges: edgeCount,
    routes: graph.routes.length,
    totalKm: totalMeters / 1000,
    avgDegree: nodeCount ? totalDegree / nodeCount : 0,
    components: globalComponents,
    isolated: isolated.length,
    perCity: graph.cities.map((city) => ({
      id: city.id,
      name: city.name,
      nodes: graph.nodes.filter((node) => node.cityId === city.id).length,
      edges: graph.edges.filter((edge) => edge.cityId === city.id).length,
      km:
        graph.edges
          .filter((edge) => edge.cityId === city.id)
          .reduce((sum, edge) => sum + edge.distanceM, 0) / 1000,
    })),
  };

  return { ok: errors.length === 0, errors, warnings, stats };
}

/* ------------------------------------------------------------------ */
/* Dijkstra                                                            */
/* ------------------------------------------------------------------ */

class MinHeap {
  constructor() {
    this.items = [];
  }

  push(item) {
    const items = this.items;
    items.push(item);
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (items[parent].distance <= items[index].distance) break;
      [items[parent], items[index]] = [items[index], items[parent]];
      index = parent;
    }
  }

  pop() {
    const items = this.items;
    if (items.length === 0) return null;
    const top = items[0];
    const last = items.pop();
    if (items.length && last) {
      items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < items.length && items[left].distance < items[smallest].distance) {
          smallest = left;
        }
        if (
          right < items.length &&
          items[right].distance < items[smallest].distance
        ) {
          smallest = right;
        }
        if (smallest === index) break;
        [items[index], items[smallest]] = [items[smallest], items[index]];
        index = smallest;
      }
    }
    return top;
  }
}

export function dijkstra(graph, startId, endId, mode = "distance") {
  const count = graph.nodes.length;
  if (
    startId < 0 ||
    endId < 0 ||
    startId >= count ||
    endId >= count ||
    !graph.nodes[startId] ||
    !graph.nodes[endId]
  ) {
    return null;
  }
  if (startId === endId) {
    return { nodeIds: [startId], edgeIds: [], distanceM: 0, timeS: 0 };
  }

  const adjacency = Array.from({ length: count }, () => []);
  for (const edge of graph.edges) {
    const timeS = edge.distanceM / ((edge.speedKph * 1000) / 3600);
    const weight = mode === "time" ? timeS : edge.distanceM;
    adjacency[edge.from].push({ to: edge.to, weight, edge });
    if (!edge.oneway) {
      adjacency[edge.to].push({ to: edge.from, weight, edge });
    }
  }

  const distance = new Float64Array(count).fill(Infinity);
  const previousNode = new Int32Array(count).fill(-1);
  const previousEdge = new Int32Array(count).fill(-1);
  const visited = new Uint8Array(count);
  const heap = new MinHeap();
  distance[startId] = 0;
  heap.push({ id: startId, distance: 0 });

  while (heap.items.length) {
    const current = heap.pop();
    if (!current || visited[current.id]) continue;
    visited[current.id] = 1;
    if (current.id === endId) break;
    for (const link of adjacency[current.id]) {
      const nextDistance = current.distance + link.weight;
      if (nextDistance < distance[link.to]) {
        distance[link.to] = nextDistance;
        previousNode[link.to] = current.id;
        previousEdge[link.to] = link.edge.id;
        heap.push({ id: link.to, distance: nextDistance });
      }
    }
  }

  if (!Number.isFinite(distance[endId])) return null;

  const nodeIds = [];
  const edgeIds = [];
  let cursor = endId;
  while (cursor !== -1) {
    nodeIds.push(cursor);
    if (cursor === startId) break;
    const edgeId = previousEdge[cursor];
    if (edgeId >= 0) edgeIds.push(edgeId);
    cursor = previousNode[cursor];
  }
  nodeIds.reverse();
  edgeIds.reverse();

  let distanceM = 0;
  let timeS = 0;
  for (const edgeId of edgeIds) {
    const edge = graph.edges[edgeId];
    distanceM += edge.distanceM;
    timeS += edge.distanceM / ((edge.speedKph * 1000) / 3600);
  }

  return { nodeIds, edgeIds, distanceM, timeS };
}

export function nodeDegree(graph, nodeId) {
  let degree = 0;
  for (const edge of graph.edges) {
    if (edge.from === nodeId || edge.to === nodeId) degree++;
  }
  return degree;
}

/* ------------------------------------------------------------------ */
/* Binary encoding (WYFN v1)                                           */
/* ------------------------------------------------------------------ */

const HEADER_SIZE = 64;
const CITY_SIZE = 48;
const ROUTE_SIZE = 40;
const NODE_SIZE = 32;
const ARC_SIZE = 20;
const encoder = new TextEncoder();

function writeFixedString(view, offset, value, bytes) {
  const encoded = encoder.encode(value || "");
  const length = Math.min(encoded.length, bytes - 1);
  for (let i = 0; i < length; i++) view.setUint8(offset + i, encoded[i]);
  for (let i = length; i < bytes; i++) view.setUint8(offset + i, 0);
}

function readFixedString(view, offset, bytes) {
  let end = offset;
  const limit = offset + bytes;
  while (end < limit && view.getUint8(end) !== 0) end++;
  const slice = new Uint8Array(view.buffer, view.byteOffset + offset, end - offset);
  return new TextDecoder().decode(slice);
}

function roadClassCode(name) {
  return (ROAD_CLASS[name] || ROAD_CLASS.local).code;
}

function arcFor(edge, from, to, intercity) {
  const speedKph = Math.max(1, Math.round(edge.speedKph));
  const distanceM = Math.max(0, Math.round(edge.distanceM));
  const travelTimeDs = Math.max(
    1,
    Math.round((distanceM / ((speedKph * 1000) / 3600)) * 10),
  );
  let flags = 0;
  if (edge.bridge) flags |= 1 << 0;
  if (edge.oneway) flags |= 1 << 1;
  if (intercity) flags |= 1 << 2;
  return {
    from,
    to,
    distanceM,
    travelTimeDs,
    speedKph,
    roadClass: roadClassCode(edge.roadClass),
    flags,
    routeId: edge.routeId == null ? NO_ROUTE : edge.routeId,
  };
}

export function encodeBinary(graph) {
  const cityCount = graph.cities.length;
  const routeCount = graph.routes.length;
  const nodeCount = graph.nodes.length;

  const arcs = [];
  for (const edge of graph.edges) {
    const intercity = edge.cityId === INTERCITY_CITY_ID;
    arcs.push(arcFor(edge, edge.from, edge.to, intercity));
    if (!edge.oneway) {
      arcs.push(arcFor(edge, edge.to, edge.from, intercity));
    }
  }
  arcs.sort((a, b) => a.from - b.from || a.to - b.to);

  const firstArc = new Uint32Array(nodeCount);
  const arcCount = new Uint32Array(nodeCount);
  let cursor = 0;
  for (let id = 0; id < nodeCount; id++) {
    firstArc[id] = cursor;
    while (cursor < arcs.length && arcs[cursor].from === id) cursor++;
    arcCount[id] = cursor - firstArc[id];
  }
  if (cursor !== arcs.length) {
    throw new Error("Arc table is not grouped correctly by source node");
  }

  const cityOffset = HEADER_SIZE;
  const routeOffset = cityOffset + cityCount * CITY_SIZE;
  const nodeOffset = routeOffset + routeCount * ROUTE_SIZE;
  const arcOffset = nodeOffset + nodeCount * NODE_SIZE;
  const fileSize = arcOffset + arcs.length * ARC_SIZE;

  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  for (let i = 0; i < 4; i++) view.setUint8(i, FORMAT_MAGIC.charCodeAt(i));
  view.setUint16(4, FORMAT_VERSION, true);
  view.setUint16(6, HEADER_SIZE, true);
  view.setUint32(8, cityCount, true);
  view.setUint32(12, routeCount, true);
  view.setUint32(16, nodeCount, true);
  view.setUint32(20, arcs.length, true);
  view.setBigUint64(24, BigInt(cityOffset), true);
  view.setBigUint64(32, BigInt(routeOffset), true);
  view.setBigUint64(40, BigInt(nodeOffset), true);
  view.setBigUint64(48, BigInt(arcOffset), true);
  view.setBigUint64(56, BigInt(fileSize), true);

  const cityFirst = new Map();
  const cityCounts = new Map();
  graph.nodes.forEach((node, index) => {
    if (!cityFirst.has(node.cityId)) cityFirst.set(node.cityId, index);
    cityCounts.set(node.cityId, (cityCounts.get(node.cityId) || 0) + 1);
  });

  graph.cities.forEach((city, index) => {
    const offset = cityOffset + index * CITY_SIZE;
    view.setUint8(offset, city.id);
    view.setUint8(offset + 1, 0);
    view.setUint8(offset + 2, 0);
    view.setUint8(offset + 3, 0);
    view.setFloat64(offset + 4, city.center.lat, true);
    view.setFloat64(offset + 12, city.center.lng, true);
    view.setUint32(offset + 20, cityFirst.get(city.id) || 0, true);
    view.setUint32(offset + 24, cityCounts.get(city.id) || 0, true);
    writeFixedString(view, offset + 28, city.name, 16);
    view.setUint32(offset + 44, 0, true);
  });

  graph.routes.forEach((route, index) => {
    const offset = routeOffset + index * ROUTE_SIZE;
    view.setUint16(offset, route.id, true);
    view.setUint16(
      offset + 2,
      route.cityId == null ? 0xffff : route.cityId,
      true,
    );
    view.setUint32(offset + 4, Math.round(route.distanceM), true);
    view.setUint8(offset + 8, roadClassCode(route.roadClass));
    view.setUint8(offset + 9, 0);
    view.setUint8(offset + 10, 0);
    view.setUint8(offset + 11, 0);
    writeFixedString(view, offset + 12, route.name, 24);
    view.setUint32(offset + 36, 0, true);
  });

  graph.nodes.forEach((node, index) => {
    const offset = nodeOffset + index * NODE_SIZE;
    view.setFloat64(offset, node.lat, true);
    view.setFloat64(offset + 8, node.lng, true);
    view.setUint32(offset + 16, node.id, true);
    view.setUint8(offset + 20, node.cityId);
    view.setUint8(offset + 21, node.kind);
    view.setUint16(offset + 22, 0, true);
    view.setUint32(offset + 24, firstArc[node.id], true);
    view.setUint32(offset + 28, arcCount[node.id], true);
  });

  arcs.forEach((arc, index) => {
    const offset = arcOffset + index * ARC_SIZE;
    view.setUint32(offset, arc.to, true);
    view.setUint32(offset + 4, arc.distanceM, true);
    view.setUint32(offset + 8, arc.travelTimeDs, true);
    view.setUint16(offset + 12, arc.speedKph, true);
    view.setUint8(offset + 14, arc.roadClass);
    view.setUint8(offset + 15, arc.flags);
    view.setUint16(offset + 16, arc.routeId, true);
    view.setUint16(offset + 18, 0, true);
  });

  return new Uint8Array(buffer);
}

export function decodeBinary(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = readFixedString(view, 0, 4);
  if (magic !== FORMAT_MAGIC) throw new Error(`Bad magic: ${magic}`);
  const version = view.getUint16(4, true);
  if (version !== FORMAT_VERSION) throw new Error(`Bad version: ${version}`);
  const headerSize = view.getUint16(6, true);
  const cityCount = view.getUint32(8, true);
  const routeCount = view.getUint32(12, true);
  const nodeCount = view.getUint32(16, true);
  const arcCount = view.getUint32(20, true);
  const cityOffset = Number(view.getBigUint64(24, true));
  const routeOffset = Number(view.getBigUint64(32, true));
  const nodeOffset = Number(view.getBigUint64(40, true));
  const arcOffset = Number(view.getBigUint64(48, true));
  const fileSize = Number(view.getBigUint64(56, true));
  if (fileSize !== bytes.byteLength) {
    throw new Error(`File size mismatch: header ${fileSize}, actual ${bytes.byteLength}`);
  }
  if (headerSize !== HEADER_SIZE) throw new Error(`Bad header size: ${headerSize}`);

  const cities = [];
  for (let i = 0; i < cityCount; i++) {
    const offset = cityOffset + i * CITY_SIZE;
    cities.push({
      id: view.getUint8(offset),
      centerLat: view.getFloat64(offset + 4, true),
      centerLng: view.getFloat64(offset + 12, true),
      firstNode: view.getUint32(offset + 20, true),
      nodeCount: view.getUint32(offset + 24, true),
      name: readFixedString(view, offset + 28, 16),
    });
  }

  const routes = [];
  for (let i = 0; i < routeCount; i++) {
    const offset = routeOffset + i * ROUTE_SIZE;
    routes.push({
      id: view.getUint16(offset, true),
      cityId: view.getUint16(offset + 2, true),
      distanceM: view.getUint32(offset + 4, true),
      roadClass: view.getUint8(offset + 8),
      name: readFixedString(view, offset + 12, 24),
    });
  }

  const nodes = [];
  for (let i = 0; i < nodeCount; i++) {
    const offset = nodeOffset + i * NODE_SIZE;
    nodes.push({
      id: view.getUint32(offset + 16, true),
      lat: view.getFloat64(offset, true),
      lng: view.getFloat64(offset + 8, true),
      cityId: view.getUint8(offset + 20),
      kind: view.getUint8(offset + 21),
      firstArc: view.getUint32(offset + 24, true),
      arcCount: view.getUint32(offset + 28, true),
    });
  }

  const arcs = [];
  for (let i = 0; i < arcCount; i++) {
    const offset = arcOffset + i * ARC_SIZE;
    arcs.push({
      to: view.getUint32(offset, true),
      distanceM: view.getUint32(offset + 4, true),
      travelTimeDs: view.getUint32(offset + 8, true),
      speedKph: view.getUint16(offset + 12, true),
      roadClass: view.getUint8(offset + 14),
      flags: view.getUint8(offset + 15),
      routeId: view.getUint16(offset + 16, true),
    });
  }

  return {
    header: {
      magic,
      version,
      headerSize,
      cityCount,
      routeCount,
      nodeCount,
      arcCount,
      cityOffset,
      routeOffset,
      nodeOffset,
      arcOffset,
      fileSize,
    },
    cities,
    routes,
    nodes,
    arcs,
  };
}

export function fnv1a32(bytes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/* ------------------------------------------------------------------ */
/* Reporting helpers                                                   */
/* ------------------------------------------------------------------ */

export function graphStats(graph, cityFilter = "all") {
  const isAll = cityFilter === "all";
  const nodes = isAll
    ? graph.nodes
    : graph.nodes.filter((node) => node.cityId === cityFilter);
  const edges = isAll
    ? graph.edges
    : graph.edges.filter((edge) => edge.cityId === cityFilter);
  const degree = new Map();
  for (const edge of edges) {
    degree.set(edge.from, (degree.get(edge.from) || 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) || 0) + 1);
  }
  const totalDegree = nodes.reduce(
    (sum, node) => sum + (degree.get(node.id) || 0),
    0,
  );
  const totalMeters = edges.reduce((sum, edge) => sum + edge.distanceM, 0);
  return {
    nodes: nodes.length,
    edges: edges.length,
    routes: graph.routes.filter(
      (route) => isAll || route.cityId === cityFilter,
    ).length,
    totalKm: totalMeters / 1000,
    avgDegree: nodes.length ? totalDegree / nodes.length : 0,
  };
}

export function routeBounds(graph, route) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const edgeId of route.edgeIds) {
    const edge = graph.edges[edgeId];
    if (!edge) continue;
    const a = graph.nodes[edge.from];
    const b = graph.nodes[edge.to];
    for (const node of [a, b]) {
      minLat = Math.min(minLat, node.lat);
      maxLat = Math.max(maxLat, node.lat);
      minLng = Math.min(minLng, node.lng);
      maxLng = Math.max(maxLng, node.lng);
    }
  }
  if (!Number.isFinite(minLat)) return null;
  return { minLat, maxLat, minLng, maxLng };
}
