"use client";

import { useState } from "react";
import { Icon } from "../components/Icon";
import { simulationBaseUrl } from "../lib/constants";
import { useFleet } from "../providers/FleetProvider";

export default function LiveMapPage() {
  const { backendVehicles, backendTrips, canManageVehicles, canManageTrips, role } = useFleet();
  const [modal, setModal] = useState<"vehicle" | "trip" | null>(null);
  const activeMapRouteCount = new Set(backendTrips.filter(trip => trip.status === "DRAFT" || trip.status === "ONGOING").map(trip => trip.vehicle_id)).size;

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />NETWORK</div>
        <h1>Live map</h1>
        <p>Registered vehicle locations and saved trip routes across your network.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
      </div>
    </div>
    <section className="panel full-map-panel">
      <div className="panel-heading">
        <div>
          <div className="panel-title">Fleet locations <span className="tiny-live"><i />BACKEND</span></div>
          <p>Saved vehicle locations and assigned trip routes · refreshes every 15 seconds</p>
        </div>
        <div className="map-actions">
          <span>{backendVehicles.length} vehicles</span>
          <span>{activeMapRouteCount} active routes</span>
          {canManageVehicles && <a className="button-secondary" href="/vehicles">Add vehicle</a>}
          {canManageTrips && <a className="button-primary" href="/trips">Plan trip</a>}
        </div>
      </div>
      <iframe className="simulation-map-frame" src={`${simulationBaseUrl}/?mode=backend`} title="Interactive fleet map showing backend vehicles and saved trip routes" referrerPolicy="strict-origin-when-cross-origin" />
      <div className="simulation-map-footer">
        <span>{role === "ADMIN" || role === "MANAGER" ? "Create a vehicle or plan a trip to update this map." : "Map access is read-only for your role."}</span>
        <span>Map data is supplied by your dashboard session.</span>
      </div>
    </section>
  </>;
}
