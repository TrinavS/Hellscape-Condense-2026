# WYFN v1 — network binary format

`simulation/static/network/network.bin` is the routing artifact for the C++ side.
It contains the three city graphs plus the inter-city corridors. The browser
viewer uses `network.json`, but both files are generated from the same source
graph by `simulation/scripts/generate-network.mjs`.

> The network is synthetic. Coordinates are real WGS84 latitude/longitude values
> inside the Mumbai, Pune and Nashik regions, but the roads are procedurally
> generated and are not navigable real-world streets.

## Conventions

- All integers are **little-endian**.
- `f32` is IEEE-754 binary32, `f64` is IEEE-754 binary64.
- `u8`, `u16`, `u32`, `u64` are unsigned integers.
- Offsets are byte offsets from the start of the file.
- Records are written at fixed sizes and explicit offsets. Do not read them with
  `sizeof(struct)` unless the struct is packed and the compiler's endianness and
  field layout match the tables below.
- Strings are UTF-8, null-padded, and may be truncated. The JSON file has the
  full names.
- Node coordinates are decimal degrees, latitude first (`lat`, `lng`).
- Node IDs are the array indices (`0 .. node_count-1`). The `id` field is stored
  for convenience and matches the index.

## File layout

| Section | Offset | Record size | Count |
|---|---|---|---|
| Header | `0` | 64 B | 1 |
| City table | `city_offset` | 48 B | `city_count` |
| Route table | `route_offset` | 40 B | `route_count` |
| Node table | `node_offset` | 32 B | `node_count` |
| Arc table | `arc_offset` | 20 B | `arc_count` |

The header stores all offsets, so a reader should never assume the sections are
contiguous in a particular order. The current generator writes them in the order
above.

## Header (64 bytes)

| Offset | Type | Field | Notes |
|---:|---|---|---|
| 0 | `char[4]` | `magic` | `"WYFN"` |
| 4 | `u16` | `version` | `1` |
| 6 | `u16` | `header_size` | `64` |
| 8 | `u32` | `city_count` | currently `4` |
| 12 | `u32` | `route_count` | currently `23` |
| 16 | `u32` | `node_count` | |
| 20 | `u32` | `arc_count` | directed arcs |
| 24 | `u64` | `city_offset` | |
| 32 | `u64` | `route_offset` | |
| 40 | `u64` | `node_offset` | |
| 48 | `u64` | `arc_offset` | |
| 56 | `u64` | `file_size` | must equal the file length |

## City record (48 bytes)

| Offset | Type | Field | Notes |
|---:|---|---|---|
| 0 | `u8` | `id` | `0` Mumbai, `1` Pune, `2` Nashik, `3` Intercity |
| 1 | `u8[3]` | `reserved` | zero |
| 4 | `f64` | `center_lat` | decimal degrees |
| 12 | `f64` | `center_lng` | decimal degrees |
| 20 | `u32` | `first_node` | first node index belonging to this city |
| 24 | `u32` | `node_count` | nodes are contiguous in the node table |
| 28 | `char[16]` | `name` | UTF-8, null-padded |
| 44 | `u32` | `reserved` | zero |

City `3` is a pseudo-city containing the inter-city highway waypoints. The three
real cities are IDs `0`, `1` and `2`. Use `node.city_id` to filter a city, and
`node.city_id == 3` to identify highway waypoints.

## Route record (40 bytes)

| Offset | Type | Field | Notes |
|---:|---|---|---|
| 0 | `u16` | `id` | `0 .. route_count-1` |
| 2 | `u16` | `city_id` | `0xFFFF` means no city (not used currently) |
| 4 | `u32` | `distance_m` | total length of the tagged arcs |
| 8 | `u8` | `road_class` | `0` local, `1` arterial, `2` highway, `3` expressway |
| 9 | `u8[3]` | `reserved` | zero |
| 12 | `char[24]` | `name` | UTF-8, null-padded, may be truncated |
| 36 | `u32` | `reserved` | zero |

Named routes are corridor tags. An arc's `route_id` points at this table
(`0xFFFF` = not part of a named route). Routing does not need the route table;
it is useful for display, penalties, or reporting.

## Node record (32 bytes)

| Offset | Type | Field | Notes |
|---:|---|---|---|
| 0 | `f64` | `lat` | WGS84 latitude, decimal degrees |
| 8 | `f64` | `lng` | WGS84 longitude, decimal degrees |
| 16 | `u32` | `id` | equals the node index |
| 20 | `u8` | `city_id` | `0`, `1`, `2`, or `3` |
| 21 | `u8` | `kind` | see below |
| 22 | `u16` | `reserved` | zero |
| 24 | `u32` | `first_arc` | index of the first outgoing arc |
| 28 | `u32` | `arc_count` | number of outgoing arcs |

Node kinds:

| Value | Kind |
|---:|---|
| 0 | intersection |
| 1 | gateway (city edge / inter-city connection) |
| 2 | highway waypoint |
| 3 | depot / labelled landmark |

The outgoing arcs for node `n` are exactly:

```text
arcs[n.first_arc .. n.first_arc + n.arc_count - 1]
```

This is a CSR-style adjacency list. The `from` node is implicit; the source of an
arc is the node whose range contains it. Arcs are sorted by source node, then by
destination node.

## Arc record (20 bytes)

| Offset | Type | Field | Notes |
|---:|---|---|---|
| 0 | `u32` | `to` | destination node index |
| 4 | `u32` | `distance_m` | rounded length in metres |
| 8 | `u32` | `travel_time_ds` | rounded travel time in deciseconds |
| 12 | `u16` | `speed_kph` | rounded design speed |
| 14 | `u8` | `road_class` | `0` local, `1` arterial, `2` highway, `3` expressway |
| 15 | `u8` | `flags` | see below |
| 16 | `u16` | `route_id` | `0xFFFF` = none |
| 18 | `u16` | `reserved` | zero |

Flags:

| Bit | Meaning |
|---:|---|
| 0 | bridge / water crossing |
| 1 | one-way road |
| 2 | inter-city arc |
| 3-7 | reserved |

Travel time is computed as:

```text
seconds  = distance_m / (speed_kph * 1000 / 3600)
travel_time_ds = max(1, round(seconds * 10))
```

Two-way logical roads are emitted as **two directed arcs** (A→B and B→A) with the
same distance, speed and route. One-way roads emit only the forward arc. This
means a reader can run Dijkstra directly over the arc table without an
undirected-edge expansion step.

## JSON companion

`network.json` is the inspectable version used by the viewer. Its top-level
shape is:

```json
{
  "meta": {
    "format": "wayfinder-network",
    "version": 1,
    "seed": 20261129,
    "crs": "WGS84",
    "synthetic": true,
    "generatedAt": "2026-11-29T...",
    "counts": { "cities": 4, "routes": 23, "nodes": 1056, "edges": 2210, "arcs": 4420 }
  },
  "cities": [
    {
      "id": 0,
      "code": "BOM",
      "name": "Mumbai",
      "isIntercity": false,
      "center": { "lat": 19.076, "lng": 72.8777 },
      "bounds": { "minLat": 18.88, "maxLat": 19.31, "minLng": 72.77, "maxLng": 73.06 },
      "polygon": [{ "lat": 19.3, "lng": 72.83 }],
      "waterPolys": [[{ "lat": 19.3, "lng": 72.9 }]],
      "rivers": [{ "name": "Mula-Mutha", "width": 0.0016, "points": [] }],
      "bridges": [{ "lat": 18.54, "lng": 73.78 }],
      "gateways": [{ "name": "Mumbai–Pune Gateway", "lat": 18.95, "lng": 72.945 }],
      "nodeCount": 384,
      "edgeCount": 912,
      "routeIds": [0, 1, 2]
    }
  ],
  "routes": [
    {
      "id": 0,
      "name": "Western Express Highway",
      "cityId": 0,
      "roadClass": "expressway",
      "speedKph": 55,
      "distanceM": 18024,
      "edgeIds": [12, 13, 14]
    }
  ],
  "nodes": [
    { "id": 0, "cityId": 0, "lat": 18.8964577, "lng": 72.8209249, "kind": 0, "label": null }
  ],
  "edges": [
    {
      "id": 0,
      "cityId": 0,
      "from": 0,
      "to": 1,
      "distanceM": 2034.7,
      "speedKph": 28,
      "roadClass": "local",
      "oneway": false,
      "routeId": null,
      "bridge": false,
      "travelTimeS": 261.6
    }
  ]
}
```

Differences between JSON and binary:

| JSON | Binary |
|---|---|
| Edges are logical undirected roads by default. | Two-way edges become two directed arcs. |
| `roadClass` is a string. | `road_class` is a `u8` code. |
| `routeId` is `null` for untagged edges. | `route_id` is `0xFFFF`. |
| Geometry (polygons, rivers, bridges) is included for rendering. | Geometry is omitted; only the routing graph is stored. |
| Full route names. | Names are capped at 24 UTF-8 bytes. |

## Manifest

`network.manifest.json` records counts, per-city totals, the seed, and an
FNV-1a 32-bit hash of both artifacts. A reader can compare
`files.bin.fnv1a32` with the hash of the file it loaded to detect a stale or
corrupt download.

## Reader checklist

1. Read the 64-byte header. Verify `magic == "WYFN"`, `version == 1`,
   `header_size == 64`, and `file_size == actual file size`.
2. Seek to `node_offset` and read `node_count` records of 32 bytes.
3. Seek to `arc_offset` and read `arc_count` records of 20 bytes.
4. Optionally seek to `city_offset` / `route_offset` for labels and route tags.
5. Build the forward-star adjacency directly from each node's
   `first_arc`/`arc_count`.
6. Run Dijkstra/A* using either `distance_m` or `travel_time_ds` as the edge
   weight. The graph is connected, so every node can reach every other node.
7. To restrict routing to one city, reject arcs whose source/destination node
   has a different `city_id` (or pre-filter the node set).
8. To include inter-city travel, keep city `3` nodes and arcs.

Pseudo-code for the core loop:

```text
for each node n:
    for i in n.first_arc .. n.first_arc + n.arc_count - 1:
        arc = arcs[i]
        relax(n.id, arc.to, weight(arc))
```

The file is intentionally small (roughly 120 KiB for the default seed), so it is
reasonable to load it fully into memory and keep the CSR arrays for the lifetime
of the routing process.
