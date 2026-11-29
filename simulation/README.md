# Wayfinder Fleet Simulation

A standalone fleet simulation for **Mumbai, Pune and Nashik**. The main view
loads visible map tiles from OpenStreetMap and one configured road route from
OSRM, then moves five vehicles toward the destination. Two begin at the source
and three begin at fixed points along the route. Vehicles never reverse or
detour. The simulation publishes their locations to Kafka when configured.

The simulation also retains a synthetic WGS84 road graph and WYFN binary export
for the local C++ routing engine. The generated graph is available under the
collapsed **Routing engine & graph tools** panel; it is no longer the default
map background or the source of live truck routes.

This lives entirely inside `simulation/` and is separate from the Next.js fleet
dashboard.

## Run the viewer

From the repository root:

```bash
python -m simulation
```

Open <http://127.0.0.1:6060>.

The page generates the graph in the browser with the shared core module, so the
map works even if the committed artifacts are stale. The committed files in
`static/network/` are what the C++ side should read.

## Connect the dashboard

The dashboard's **Live map** embeds this viewer in backend mode. Run the Flask
fleet backend, the dashboard, and this simulation viewer. By default, the
dashboard expects the map at `http://127.0.0.1:6060`; set
`NEXT_PUBLIC_SIMULATION_URL` to the simulation viewer's reachable URL when
they are hosted on different machines or domains.

In backend mode, the simulation does not create its demo fleet. The dashboard
sends its backend response data to the embedded viewer using a restricted
`postMessage` feed; the access token and driver contact/license fields are not
sent to the simulation. Vehicle markers use each saved vehicle location, and
one planned route per vehicle combines ordered stops across its saved DRAFT and
ONGOING trips. The dashboard refreshes fleet data every 15 seconds. To create
data, an ADMIN or MANAGER can add a vehicle or plan a trip from the map; trip
assignment and driver selection remain handled by the backend dispatch API.
Other roles can view the map.

Kafka telemetry updates each registered vehicle's latest location and movement
status in the backend. The dashboard map refreshes that data every five seconds.
Backend mode remains a viewer for saved backend locations and trips; the
standalone simulation page is the Kafka producer. Route geometry remains part
of saved trip data and is not written by telemetry events.

## Fleet simulation controls

- View a real OpenStreetMap basemap with visible attribution.
- Load the configured road route through the simulation's same-origin `/api/routing/live-route` endpoint. That endpoint calls the public OSRM demo and caches repeated lookups.
- Watch five vehicles move in one direction along the same route. Two start at the source; three start at 25%, 50%, and 75% route progress. All stop at the destination.
- Pause or resume the simulation, reset the fleet, and choose 1×, 2× or 4× simulation time.
- Inspect each vehicle's position, speed, ETA, fuel and trip progress, and toggle vehicle, route and synthetic graph layers.

## Kafka producer setup

Set these values in the root `.env` file before starting the simulation:

```dotenv
KAFKA_BOOTSTRAP_SERVERS=localhost:9092
KAFKA_TOPICS=vehicle.telemetry
SIMULATION_KAFKA_TOPIC=vehicle.telemetry
SIMULATION_VEHICLE_IDS=<uuid-1>,<uuid-2>,<uuid-3>,<uuid-4>,<uuid-5>
SIMULATION_ROUTE_ID=mumbai-thane
SIMULATION_SPEED_KPH=42
SIMULATION_TELEMETRY_INTERVAL_SECONDS=1
```

The five IDs must already exist in the backend and should be dedicated test
vehicles. `SIMULATION_ROUTE_ID` accepts one of `mumbai-thane`, `navi-panvel`,
`mumbai-pune`, `pune-lonavala`, `pune-nashik`, or `nashik-sinnar`; it defaults
to `mumbai-thane`. The backend consumer must subscribe to the producer topic
through `KAFKA_TOPICS`. Optional SASL/SSL variables are shared with the backend
consumer. The simulation loads `.env` on startup and shows **LOCAL ONLY** when
Kafka settings or the five UUIDs are missing. See
[`backend/TELEMETRY_FORMAT.md`](../backend/TELEMETRY_FORMAT.md) for the event
contract. `SIMULATION_SPEED_KPH` sets the baseline speed; the five vehicles
use fixed offsets of −4, −2, 0, +2, and +4 km/h so the two vehicles at the
source separate as they move. The browser posts snapshots to
`POST /api/telemetry`; the Flask service publishes each event separately to
Kafka, keyed by its vehicle UUID. Kafka credentials remain server-side.

## Network graph tools

- Switch between **All cities**, Mumbai, Pune and Nashik.
- Pan, scroll-zoom, and fit the current city or route bounds.
- Toggle local, arterial, highway, node and label layers.
- Hover a node to see its ID, city, kind, degree and exact lat/lng.
- Jump directly to any node ID with the inspector search box.
- Click a node to inspect it, copy its coordinates, or set it as route start/end.
- Click two nodes to run a frontend Dijkstra preview by **distance** or
  **travel time**. The path is highlighted with total km, minutes and node count.
- Click a named route to highlight its corridor and fit it in view.
- Change the seed and regenerate the entire network.
- Download `network.bin` and `network.json` for the current graph.

The [OSRM public demo policy](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server)
restricts use to reasonable non-commercial requests, asks clients not to exceed
one request per second, and provides no uptime guarantee. The route endpoint in
this folder serializes and caches requests. Route geometry uses the
[OSRM Route service](https://project-osrm.org/docs/v5.24.0/api/#route-service).
Set
`WAYFINDER_OSRM_URL` to a compatible OSRM server if you use a different one.
OpenStreetMap tiles are requested only for the visible viewport; the viewer
does not bulk-prefetch tiles and follows the
[OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
The map displays © OpenStreetMap contributors attribution.

URL parameters are supported:

```text
http://127.0.0.1:6060/?city=mumbai
http://127.0.0.1:6060/?city=pune&seed=42
http://127.0.0.1:6060/?city=2
```

`city` accepts a name, a code (`BOM`, `PNQ`, `ISK`) or an ID (`0`, `1`, `2`).
`seed` accepts a non-negative integer. You can also deep-link a route preview:

```text
http://127.0.0.1:6060/?city=pune&from=384&to=410
```

`from` and `to` are node IDs from the graph (the same IDs stored in the binary).
The viewer fits the calculated path and fills the route panel.

## Regenerate the artifacts

```bash
node simulation/scripts/generate-network.mjs
node simulation/scripts/generate-network.mjs --seed 42
node simulation/scripts/generate-network.mjs --check
```

The script writes:

```text
simulation/static/network/network.bin
simulation/static/network/network.json
simulation/static/network/network.manifest.json
```

`--check` validates and round-trips the binary without writing files.

## Files

```text
simulation/
  __main__.py                      Flask entry point (port 6060)
  templates/index.html             standalone viewer page
  static/network.css               viewer styles
  static/network-core.js           generator, validation, Dijkstra, WYFN encoder
  static/network-ui.js             canvas rendering and interactions
  static/network/network.bin       C++ routing artifact (WYFN v1)
  static/network/network.json      inspectable graph + rendering geometry
  static/network/network.manifest.json
  scripts/generate-network.mjs     Node CLI for the artifacts
  FORMAT.md                        binary layout, JSON schema, reader checklist
```

## Graph shape

The default seed (`20261129`) produces roughly:

| City | Nodes | Edges | Road length |
|---|---:|---:|---:|
| Mumbai | ~390 | ~900 | ~1.2k km |
| Pune | ~320 | ~710 | ~1.1k km |
| Nashik | ~250 | ~530 | ~650 km |
| Intercity | ~110 | ~110 | ~360 km |
| **Total** | **~1,050** | **~2,200** | **~3.3k km** |

The generator uses a deterministic PRNG, a jittered grid, nearest-neighbour
street connections, named corridors, ring roads, cul-de-sacs, river/coast water
masks, bridges, and connectivity repair. Every city is connected internally and
all three are joined by:

- Mumbai–Pune Expressway
- Mumbai–Nashik Highway (NH-3)
- Pune–Nashik Highway (NH-60)

Nodes are stored as decimal-degree `lat` / `lng` (WGS84). The binary also stores
each node's city and kind, and the arcs carry distance, travel time, speed, road
class, bridge/one-way/intercity flags and an optional named-route ID.

## Binary contract for C++

`network.bin` is **WYFN v1**, little-endian, with fixed-size records and a
CSR-style arc table. See [`FORMAT.md`](./FORMAT.md) for the complete byte layout,
flags, city/node/route IDs, JSON schema and a reader checklist.

Quick facts:

- Header: 64 B, magic `WYFN`, version `1`.
- City record: 48 B; IDs `0` Mumbai, `1` Pune, `2` Nashik, `3` Intercity.
- Route record: 40 B.
- Node record: 32 B (`f64 lat`, `f64 lng`, city, kind, `first_arc`, `arc_count`).
- Arc record: 20 B (`to`, `distance_m`, `travel_time_ds`, `speed_kph`,
  `road_class`, `flags`, `route_id`).
- Two-way roads are emitted as two directed arcs, so Dijkstra can run directly
  on the arc table.
- The file is about 120 KiB for the default seed.

No C++ source is included in this folder. `FORMAT.md` is written so the reader
can be implemented without reverse-engineering the generator.

## Validation

`validateNetwork()` (called by the viewer and the CLI) checks:

- sequential node/edge IDs and finite coordinates,
- no self-loops or duplicate edges,
- positive distance and speed on every edge,
- no isolated nodes,
- each city is a single connected component,
- the whole graph is a single connected component,
- every named-route edge exists and is tagged with the right route ID,
- binary round-trip counts and node order.

The viewer shows a green **Valid graph** badge when these pass.

## Notes

- Truck telemetry is simulated and does not represent real vehicles or GPS.
- The OSRM routes use OpenStreetMap road data; route durations are estimates and do not include live traffic.
- If live routing fails, the viewer falls back to the synthetic graph so trucks can continue moving. The fallback is marked in the fleet status and route styling.
- The OSM standard tile service is best-effort and has no uptime guarantee; use a dedicated provider or self-hosted tiles for production or high-volume traffic.
- No API key is required for the public demo endpoints used by this local viewer.
- Flask is already in the repository `requirements.txt`.
