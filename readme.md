# Wayfinder Fleet Operations

Wayfinder is a fleet operations dashboard with a Flask/MongoDB backend, a C++17 dispatch optimizer, a live simulation map, Kafka ingestion, and an ORS-based route/geocoding integration. Operators can dispatch trips manually or submit incoming requests for automatic batched assignment.

## Features

- Vehicle and driver directories with role-protected backend operations.
- Vehicle creation requires a unique registration ID and a place name; the backend geocodes the place and stores resolved coordinates. The vehicle directory shows registration and backend vehicle IDs.
- Manual trip assignment using the C++ fleet engine, which selects available vehicles and compatible drivers.
- Automatic dispatch for queued requests, with a configurable batching window and retries when resources become available.
- Request lifecycle tracking: `RECEIVED`, `PLANNED`, `ASSIGNED`, `ACTIVE`, `COMPLETED`, and `BLOCKED`, including reasons such as `NO_DRIVER`.
- Place-name trip entry. The backend resolves pickup and drop-off names with OpenRouteService (ORS), then uses the resulting coordinates for assignment and route calculation.
- ORS road geometry, route distance and estimated duration, plus reverse-geocoded place labels when configured.
- Kafka production by the deterministic five-vehicle simulation and Kafka consumption of vehicle GPS/status events and dispatch requests. Telemetry updates backend locations and appears on the live map.
- Telemetry uses versioned JSON events with WGS84 `{ "lat", "lon" }` coordinates; see [backend/TELEMETRY_FORMAT.md](backend/TELEMETRY_FORMAT.md). The simulation publishes to Kafka; the backend consumes the configured topic.
- Control center for active work, upcoming assignments, blocked requests, and fleet alerts; operators can retry blocked requests, start/complete trips, or use manual assignment.
- Maintenance scheduling and status updates. Vehicles under active maintenance are excluded from dispatch.
- Fleet map viewer using the generated regional network as its backdrop and backend-supplied vehicle positions and saved routes.
- Costing workspace for fuel and energy estimates. Its editable assumptions and fill-up history remain in browser local storage.

## Repository layout

```text
backend/
  __main__.py                 Flask application entry point
  src/routes/                 Authenticated fleet, trip, maintenance, costing, and dashboard APIs
  src/models/                 MongoEngine models, including telemetry and dispatch requests
  src/services/               C++ engine adapter, automatic dispatch, Kafka, and ORS clients
  core/                       C++ fleet optimizer and pybind11 bindings
  TELEMETRY_FORMAT.md         Kafka event schema and examples
frontend/
  app/                        Next.js dashboard and backend API proxy
simulation/
  __main__.py                 Flask simulation/map service on port 6060
  static/network/             Generated map network artifacts
```

## Configuration

Create an untracked `.env` file in the repository root. Start from `.env.example` and provide at least:

```dotenv
DB_URI=mongodb://...
JWT_SECRET_KEY=use-a-long-random-secret
OPENROUTESERVICE_API_KEY=your-ors-key
```

The ORS API key is used by the backend only. Place-name lookup and road directions require a valid key and available account quota. The route profile defaults to `driving-hgv`; set `OPENROUTESERVICE_PROFILE=driving-car` if that profile is appropriate for your ORS account. ORS estimates are not live-traffic ETAs.

Automatic request batching defaults to two seconds. Set `DISPATCH_BATCH_WINDOW_SECONDS` to adjust it. Other ORS base URL settings are documented in `.env.example`.

### Kafka

Configure the producer and consumer with the same `KAFKA_*` variables: `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_TOPICS`, and the optional SASL/SSL settings. `KAFKA_TOPICS` must name one topic for the simulation producer (and may list several topics or patterns for the backend consumer). Set `SIMULATION_VEHICLE_IDS` to five existing backend UUIDs reserved for simulation. Optional settings include `KAFKA_AUTO_OFFSET_RESET` and SASL/SSL variables described in `backend/src/services/kafka_consumer.py`. Leave `KAFKA_MESSAGE_HANDLER` unset to use the built-in fleet event handler. Unknown/non-JSON records are logged and ignored; invalid recognized events are not silently applied.

Supported event types are:

- `vehicle.telemetry`: registered vehicle ID, location, moving/speed fields, status, and optional trip lifecycle update.
- `dispatch.request`: request ID, load, pickup/drop-off place names or coordinates, and priority.

See [backend/TELEMETRY_FORMAT.md](backend/TELEMETRY_FORMAT.md) for full payloads. A single consumer thread starts inside the backend process when broker and topic settings are present (disable it with `KAFKA_CONSUMER_ENABLED=0`). It reads every partition directly without joining a consumer group, so no group ACL is needed; offsets are not committed, so each start resumes from `KAFKA_AUTO_OFFSET_RESET` (`latest` by default) and each running instance sees all partitions. Fetch buffers are capped and polls are limited to 100 records to keep memory bounded. Keep API keys, broker credentials, and database credentials out of source control.

## Run the backend

Install Python dependencies and build the C++ extension first. From the repository root:

```bash
python -m pip install -r requirements.txt
python -m backend
```

The backend listens on port `6050` by default (`PORT` overrides it). MongoDB and `JWT_SECRET_KEY` must be configured. The C++ optimizer must be importable from `backend/core/build` or the path selected by `FLEET_ENGINE_PATH`.

The Docker image runs gunicorn with one worker and two threads; that same worker also hosts the Kafka consumer thread. Keep the worker count at one: a group-less consumer in each worker would process every message more than once. Set `MEMORY_LOG_INTERVAL_SECONDS` (for example `60`) to log container RSS when diagnosing memory pressure.

### Manual and automatic dispatch

- The dashboard's Trips page provides manual optimization and assignment.
- The Control Center accepts place names and queues requests for batched automatic assignment.
- Authenticated `POST /api/trip/requests` accepts one request or a `{ "requests": [...] }` batch. Place endpoints can be `{ "place": "Indiranagar, Bengaluru" }` or coordinate objects.
- The Kafka `dispatch.request` event uses the same place-name or coordinate format.
- Blocked requests remain visible with their engine reason. They can be retried manually or automatically when relevant fleet resources become available.
- Managers and administrators can start and complete assigned trips from the Trips page. Completion releases eligible reserved capacity and driver resources.

## Run the frontend

Requirements: Node.js and npm.

```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The frontend proxies API calls to `http://127.0.0.1:6050` by default; set `BACKEND_API_URL` to override it. For the standalone simulation viewer, set `NEXT_PUBLIC_SIMULATION_URL` if it is not at `http://127.0.0.1:6060`.

## Run the simulation map

From the repository root:

```bash
python -m simulation
```

The viewer listens on port `6060`. In standalone mode, it simulates five vehicles on one fixed route and publishes a vehicle telemetry snapshot to Kafka once per configured interval. Two vehicles start at the source and three start at fixed points along the route; all stop at the destination. In backend map mode, the dashboard continues to send its authenticated fleet snapshot to the map using a window message. The map displays registered vehicle positions, telemetry movement/speed, and saved trip road geometry.

## Build the C++ engine

Requirements: a C++17 compiler, CMake, Python development headers, and pybind11.

```bash
python -m pip install pybind11
cmake -S backend/core -B backend/core/build \
  -DBUILD_PYTHON_BINDINGS=ON \
  -DBUILD_ENGINE_TESTS=ON \
  -DBUILD_ENGINE_BENCHMARKS=ON \
  -Dpybind11_DIR="$(python -m pybind11 --cmakedir)"
cmake --build backend/core/build -j
```

Native checks and the optional benchmark can be run with `ctest --test-dir backend/core/build --output-on-failure` and `backend/core/build/assignment_bench`.

## Access control and operational notes

- Backend endpoints enforce role-based permissions. The frontend hides management actions that are not available to the signed-in role; backend authorization remains authoritative.
- Vehicle telemetry is accepted only for vehicle IDs already registered in the backend.
- The generated simulation network is synthetic; ORS route geometry is separate from that backdrop.
- ORS requests are made by the backend. Geocoding or directions failures are surfaced to place-name intake or logged for routing, respectively; no guessed coordinates are substituted.
- Costing rates and efficiencies are planning assumptions, not live market prices or an accounting ledger. Costing preferences and fill-up history are stored in browser local storage, not MongoDB.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.



