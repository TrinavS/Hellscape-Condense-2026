# Wayfinder Fleet Operations

Wayfinder is a fleet operations workspace for managing vehicles, drivers, trips, dispatch requests, maintenance, and operating costs. It combines a Next.js dashboard, a Flask API backed by MongoDB, a C++17 assignment optimizer exposed to Python with pybind11, and an optional Kafka telemetry pipeline. A separate Flask simulation viewer can publish repeatable vehicle telemetry for demonstrations.

The fleet shown in the simulator is synthetic. The application does not connect to or control real trucks. Route and duration values from public routing services are estimates and do not include live traffic.

## What the application does

- **Overview and control center:** Summarizes vehicles, drivers, active trips, utilization, fatigue, fuel watchlists, and alerts. The dispatch control center shows queued, assigned, and blocked requests, and supports retrying blocked work.
- **Vehicles and drivers:** Browse and manage fleet records, filter directories, and inspect vehicle and driver details. Vehicle registration IDs must be unique. New vehicles can be located from a place name through OpenRouteService (ORS), or supplied coordinates.
- **Trips and dispatch:** Assign trips manually or submit delivery requests for automatic batched assignment. The backend checks vehicle availability and capacity and driver compatibility, then calls the C++ optimizer. Requests move through `RECEIVED`, `PLANNED`, `ASSIGNED`, `ACTIVE`, `COMPLETED`, or `BLOCKED`; blocked requests include a reason and can be retried. Managers and admins can start and complete trips.
- **Routing and places:** ORS can resolve pickup and drop-off place names, calculate road geometry, distance, and estimated duration, and provide place labels. Routing enriches saved assignments when available; estimates are not live-traffic ETAs.
- **Live map and telemetry:** View saved fleet locations, movement data, and trip routes on the map. The standalone simulator moves five test vehicles along a configured road route and can publish telemetry to Kafka. The dashboard consumes persisted locations from the backend.
- **Maintenance:** Schedule vehicle maintenance and update its status. Vehicles in active maintenance are excluded from dispatch and can become available again when maintenance is completed or cancelled, if no other active record remains.
- **Driver shifts and fatigue:** Record driving shifts and breaks and calculate an explainable operational fatigue estimate from recorded activity. It is an estimate, not a medical assessment or prediction.
- **Costing:** Review estimated trip fuel or energy spend by powertrain, adjust price and efficiency assumptions, use the trip cost calculator, export estimates, and print a summary. Fuel fill-ups are recorded through the backend; costing assumptions and the fill-up history view also use browser local storage. Estimates are planning inputs, not live prices or a full accounting ledger.
- **Accounts and access:** Users sign in with a role-based account. Admins can create staff accounts and manage access; managers handle fleet operations; HR manages driver and maintenance workflows; accountants have fleet read access and costing access. Protected operations are enforced by backend role checks as well as role-aware navigation and controls in the frontend. There is no separate Viewer account role in the current implementation.
- **Workspace preferences:** Toggle light and dark themes; the theme preference is saved in browser local storage.

## Architecture

```text
Next.js dashboard (port 3000)
  ├─ authenticated API proxy ──> Flask backend (port 8020 by default)
  │                                ├─ MongoDB records
  │                                ├─ C++17 assignment engine (pybind11)
  │                                ├─ ORS geocoding and directions (optional key)
  │                                └─ Kafka consumer (optional)
  └─ embedded simulation viewer <── Flask simulation service (port 6060)
                                      └─ Kafka telemetry producer (optional)
```

The browser calls the Next.js API proxy, which forwards requests to Flask. The Flask backend stores application data in MongoDB, applies authorization, and coordinates the optimizer and external integrations. When Kafka is configured, the simulation publishes versioned telemetry events and the backend consumes them to update registered vehicle locations and telemetry records. See [backend/TELEMETRY_FORMAT.md](backend/TELEMETRY_FORMAT.md) for event schemas and examples.

## Repository layout

```text
backend/
  __main__.py                 Flask application and optional Kafka consumer startup
  src/auth/                   Login, staff account creation, and JWT authentication
  src/routes/                 Fleet, trip, dashboard, maintenance, fatigue, and costing APIs
  src/models/                 MongoEngine documents for fleet and operations data
  src/services/               Dispatch, optimizer adapter, Kafka, ORS, and fatigue services
  core/                       C++17 assignment optimizer, pybind11 bindings, tests, benchmark
  TELEMETRY_FORMAT.md         Kafka event format and dispatch request contract
frontend/
  app/                        Next.js App Router dashboard and API proxy
simulation/
  __main__.py                 Standalone map and simulation service on port 6060
  static/network/             Synthetic regional graph and routing artifacts
docs/
  diagrams/                   Architecture, dispatch, and telemetry pipeline diagrams
```

## Requirements

- Python 3.10 or newer (the Docker image currently uses Python 3.13)
- Node.js and npm
- MongoDB
- A C++17 compiler, CMake, and Python development headers to build the optimizer
- Kafka only if using streamed telemetry or Kafka dispatch requests
- An ORS API key for place-name geocoding and ORS directions

## Configuration

Create a root `.env` file from [`.env.example`](.env.example). At minimum, set:

```dotenv
DB_URI=mongodb://localhost:27017/wayfinder
JWT_SECRET_KEY=replace-with-a-long-random-secret
OPENROUTESERVICE_API_KEY=your-ors-key
```

`DB_URI` and `JWT_SECRET_KEY` are required by the backend. The ORS key is needed for place-name lookup and ORS route requests. The default profile is `driving-hgv`; set `OPENROUTESERVICE_PROFILE=driving-car` if that profile is enabled for your account. The ORS base URL and geocoding URL can be overridden with the variables in `.env.example`.

Automatic dispatch collects requests for `DISPATCH_BATCH_WINDOW_SECONDS` (default `2`) before planning a batch. The backend listens on `PORT` (default `8020` when run directly). The Docker image defaults to port `8020` as well.

### Kafka settings

The producer and consumer share `KAFKA_BOOTSTRAP_SERVERS`, `KAFKA_TOPICS`, and optional SASL/SSL settings. Configure `KAFKA_TOPICS` as the single producer topic for the simulator; the backend consumer accepts a comma-separated topic list or pattern. Set `SIMULATION_VEHICLE_IDS` to five comma-separated UUIDs for vehicles already registered in MongoDB and reserved for the simulator. Other simulation settings include `SIMULATION_ROUTE_ID`, `SIMULATION_SPEED_KPH`, and `SIMULATION_TELEMETRY_INTERVAL_SECONDS`.

The backend starts an in-process consumer when broker and topic values are present; set `KAFKA_CONSUMER_ENABLED=0` to disable it. The consumer reads partitions directly without a consumer group and does not commit offsets, so restarts resume according to `KAFKA_AUTO_OFFSET_RESET` (default `latest`). The provided Docker command uses one worker because each worker would otherwise consume each message independently. Keep broker, database, JWT, and ORS credentials out of source control.

## Build the C++ assignment engine

From the repository root, install Python dependencies and build the pybind11 module:

```bash
python -m pip install -r requirements.txt
python -m pip install pybind11
cmake -S backend/core -B backend/core/build `
  -DBUILD_PYTHON_BINDINGS=ON `
  -DBUILD_ENGINE_TESTS=ON `
  -DBUILD_ENGINE_BENCHMARKS=ON `
  -Dpybind11_DIR="$(python -m pybind11 --cmakedir)"
cmake --build backend/core/build --config Release --parallel
```

The backend must be able to import the compiled extension from `backend/core/build`, or from the location set in `FLEET_ENGINE_PATH`. To run the optional native checks and benchmark after building:

```bash
ctest --test-dir backend/core/build --output-on-failure
backend/core/build/assignment_bench
```

## Run locally

Start each service in its own terminal from the repository root unless the command says otherwise.

### Backend

With MongoDB running, root `.env` configured, and the C++ module built:

```bash
python -m backend
```

The Flask API listens on `http://127.0.0.1:8020` by default. The API health endpoint is `/api/test`.

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The frontend API proxy defaults to `http://127.0.0.1:8020`; set `BACKEND_API_URL` to use a different backend address. The embedded viewer defaults to `http://127.0.0.1:6060`; set `NEXT_PUBLIC_SIMULATION_URL` when the viewer is hosted elsewhere.

The dashboard requires a user account. Create the initial administrator using the backend's documented seed helper, then sign in; admins can create manager, accountant, and HR accounts from the RBAC page. Public registration, if used through the API, creates an HR account and should not be treated as administrator provisioning.

### Simulation and live map

```bash
python -m simulation
```

Open [http://127.0.0.1:6060](http://127.0.0.1:6060) for the standalone viewer. It loads visible OpenStreetMap tiles and a configured road route through the simulation's OSRM-backed endpoint, then moves five simulated vehicles along the route. Controls include pause/resume, reset, and 1×/2×/4× simulation time. The synthetic regional road graph is available in the viewer's graph tools and is also exported for the local C++ routing work. See [simulation/README.md](simulation/README.md) for route options, graph tooling, Kafka producer setup, and map service notes.

For backend mode in the dashboard, run the backend, frontend, and simulation service. The dashboard sends a restricted fleet snapshot to the embedded map; it does not send authentication tokens or driver contact/license data. Backend map positions reflect saved backend locations and telemetry, and trip route geometry comes from saved trip data.

### Docker backend

Build the backend image from the repository root with `docker build -t wayfinder-backend .`, then provide the required environment variables when running it. The image builds the C++ extension and starts Gunicorn on port `8020`. It includes the Flask backend, not the Next.js frontend or the simulation viewer.

## Dispatch workflow

Manual assignments are available in the Trips workspace. For queued assignment, an authenticated manager or admin can submit `POST /api/trip/requests` with one request or a `{ "requests": [...] }` batch. A pickup/drop endpoint may be a place string, `{ "place": "..." }`, or a coordinate object. Requests are briefly batched, checked against eligible fleet resources, and passed to the C++ assignment engine. A successful match reserves vehicle capacity and the driver and saves the trip; a request without a match is recorded as blocked with a reason. Blocked requests can be retried manually or reconsidered when eligible fleet resources become available.

The Kafka consumer also accepts `dispatch.request` events. See [backend/TELEMETRY_FORMAT.md](backend/TELEMETRY_FORMAT.md) for required fields and examples. Managers and admins can start or complete assigned trips in the application; completing a trip releases eligible driver and vehicle resources.

## Access and data notes

- Backend endpoints enforce roles. The frontend adapts navigation and controls to the signed-in role, while backend authorization is authoritative.
- Current roles are `ADMIN`, `MANAGER`, `HR`, and `ACCOUNTANT`. Admins manage staff accounts; managers perform core fleet and trip operations; HR manages driver and maintenance workflows; accountants can view fleet and work with costing.
- The simulator sends telemetry only for IDs already registered in the backend. Demo telemetry does not represent real truck GPS.
- The generated network is synthetic and serves graph tools and fallback use. The standalone demo route uses OSRM road geometry; saved dispatch routes can use ORS geometry. These are distinct routing paths.
- Costing assumptions and the fill-up history view are kept in browser local storage; fuel log records are stored through the backend. Do not treat estimated costs as a financial ledger.
- OpenStreetMap tiles, the public OSRM demo, Kafka, MongoDB, and ORS are external services with their own availability and usage limits.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
