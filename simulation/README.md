# Wayfinder Network Lab

A standalone simulation viewer and graph generator for **Mumbai, Pune and
Nashik**. It builds dense, synthetic road networks with real WGS84 latitude /
longitude nodes, named corridors, and inter-city highways, then exposes the
graph in a browser and as a compact `.bin` file for a C++ router.

This lives entirely inside `simulation/` and is separate from the Next.js fleet
dashboard.

## Run the viewer

From the repository root:

```bash
python simulation/__main__.py
```

Open <http://127.0.0.1:6060>.

The page generates the graph in the browser with the shared core module, so the
map works even if the committed artifacts are stale. The committed files in
`static/network/` are what the C++ side should read.

## What you can do in the viewer

- Switch between **All cities**, Mumbai, Pune and Nashik.
- Pan, scroll-zoom, and fit the view.
- Toggle local, arterial, highway, node and label layers.
- Hover a node to see its ID, city, kind, degree and exact lat/lng.
- Jump directly to any node ID with the inspector search box.
- Click a node to inspect it, copy its coordinates, or set it as route start/end.
- Click two nodes to run a frontend Dijkstra preview by **distance** or
  **travel time**. The path is highlighted with total km, minutes and node count.
- Click a named route to highlight its corridor and fit it in view.
- Change the seed and regenerate the entire network.
- Download `network.bin` and `network.json` for the current graph.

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

- The roads are synthetic and are not suitable for real navigation.
- Coordinates use real city regions for plausibility, not surveyed road data.
- The viewer has no external map tiles, API keys or network dependencies.
- Flask is already in the repository `requirements.txt`.
