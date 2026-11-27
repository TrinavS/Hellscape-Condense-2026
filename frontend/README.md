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

The workspace currently uses sample data in the browser. Navigation, search, status filters, vehicle sorting, role previews, theme toggle, and add vehicle/driver/trip forms work locally. The map is a stylized preview and does not use GPS or a tile provider.

The API, authentication, live telemetry, persistent CRUD, invitations, and server-enforced permissions still need a backend contract and endpoint implementation. Role gating in the browser only controls the interface; it is not a security boundary.

The visual system follows the Calm Mobility palette: Deep Navy `#142D4E`, Ocean Blue `#247BA0`, Teal `#35AFA0`, Warm White `#F3F6F5`, and Charcoal `#263746`.
