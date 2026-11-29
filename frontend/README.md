# Wayfinder fleet workspace

A responsive fleet management frontend built in the existing Next.js App Router project.

## Run locally

From this directory, install the locked dependencies and start the development server:

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Current scope

The dashboard connects to the Flask backend through its API proxy. It includes authenticated fleet and driver management, trip dispatch and lifecycle views, maintenance, costing, role-based controls, and a live-map viewer. New vehicles require a registration ID and place name; the backend geocodes the place. Vehicle listings show backend vehicle IDs and registration IDs.

The map displays backend fleet positions, telemetry, and saved trip routes. Kafka telemetry is consumed by the backend; the simulation is not yet a Kafka producer. Backend authorization remains authoritative; frontend role checks only control displayed actions.

The visual system follows the Calm Mobility palette: Deep Navy `#142D4E`, Ocean Blue `#247BA0`, Teal `#35AFA0`, Warm White `#F3F6F5`, and Charcoal `#263746`.
