# Wayfinder Fleet Intelligence

Wayfinder is a fleet operations dashboard for reviewing vehicles, drivers, trips, route activity, and fuel costs. The repository contains a Next.js frontend, a Flask application scaffold, and a C++17 fleet optimization engine exposed through pybind11.

> **Project status:** the current dashboard is a frontend demo using sample fleet records. The costing workspace stores its editable assumptions and fill-up history in the browser. The Flask entry point currently registers only the test route. Connect and validate a production data source before treating dashboard values as live fleet or accounting data.

## Features

- Fleet overview with operational summary cards, schedule, and a stylized regional map.
- Vehicle, driver, trip, and role-preview screens with local demo interactions.
- Costing workspace with EV, petrol, diesel, and CNG scenarios; editable unit prices and efficiencies; trip cost estimates; and a fill-up log that calculates measured mileage, unit price, and cost per kilometre.
- Light and dark themes, responsive layouts, and sidebar navigation.
- C++17 engine for capacity-aware assignment, rectangular optimal assignment, unassigned delivery reporting, and pickup/drop-off route ordering.
- Native C++ checks and an optional assignment benchmark.

## Technology

- Frontend: Next.js App Router, React, TypeScript, CSS Modules, Tailwind CSS.
- Backend scaffold: Flask, MongoEngine, PyMongo.
- Optimization engine: C++17, pybind11, and CMake.

## Repository layout

```text
backend/
  core/                  C++ fleet engine, bindings, native checks, benchmark
  src/                   Flask routes, models, and database module
frontend/
  app/                   Next.js dashboard and costing workspace
```

## Run the frontend

Requirements: Node.js and npm.

```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). For a production build, run `npm run build`, then `npm run start`.

### Costing calculations

Trip estimates use the distance recorded on each trip and the assigned vehicle's fuel type:

- Energy required = trip distance ÷ efficiency.
- Estimated fuel expense = energy required × price per unit.
- Cost per kilometre = price per unit ÷ efficiency.
- Measured mileage from a fill-up = distance since last fill ÷ energy added.
- Actual unit price = amount paid ÷ energy added.
- Actual cost per kilometre = amount paid ÷ distance.

The starting rates and efficiencies are editable planning examples, not live market prices. The fill-up form can optionally apply its measured price and mileage to that fuel type's estimates. These settings and entries are saved to browser local storage and are not shared across devices or written to MongoDB.

## Build and check the C++ engine

Requirements: a C++17 compiler and CMake. Building the Python module additionally requires Python development headers and pybind11 installed in the selected environment.

From the repository root on Fedora/Linux, using the project virtual environment:

```bash
./venv/bin/python -m pip install pybind11
cmake -S backend/core -B backend/core/build \
  -DBUILD_PYTHON_BINDINGS=ON \
  -DBUILD_ENGINE_TESTS=ON \
  -DBUILD_ENGINE_BENCHMARKS=ON \
  -Dpybind11_DIR="$(./venv/bin/python -m pybind11 --cmakedir)"
cmake --build backend/core/build -j
ctest --test-dir backend/core/build --output-on-failure
./backend/core/build/assignment_bench
```

To build only the native C++ checks and skip Python bindings, configure with `-DBUILD_PYTHON_BINDINGS=OFF`. The benchmark target is optional and is enabled with `-DBUILD_ENGINE_BENCHMARKS=ON`.

## Backend status

The Flask entry point is `backend/__main__.py` and uses port `6050` in debug mode. It currently registers `/api/test` only. The database module expects `DB_URI` and connects MongoEngine and PyMongo, but the app entry point does not initialize or register the database-backed vehicle, driver, or trip API as a production service. Configure and verify database access before using those modules; never commit credentials.

## Data and security notes

- Dashboard records are sample frontend state; they are not fetched from the Flask application.
- The map is a visual preview and does not use a GPS provider or live telemetry.
- Browser role previews are for interface demonstration only. Enforce authorization in the backend before deployment.
- Costing inputs are estimates until replaced with verified fleet and supplier data. They are not an accounting ledger.
- Store secrets in environment variables or a local, untracked `.env` file. Do not publish database URIs, passwords, or API keys.

## License

No license is currently specified. Add a license file before redistributing this project under open-source terms.
