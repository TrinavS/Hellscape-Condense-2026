"use client";

import { useCallback, useEffect, useRef } from "react";
import { Icon } from "../components/Icon";
import { simulationBaseUrl } from "../lib/constants";
import { useFleet } from "../providers/FleetProvider";

export default function LiveMapPage() {
  const { backendVehicles, backendDrivers, backendTrips, canManageVehicles, canManageTrips, role } = useFleet();
  const mapFrameRef = useRef<HTMLIFrameElement>(null);
  const mapReadyRef = useRef(false);
  const activeMapRouteCount = new Set(backendTrips.filter(trip => trip.status === "DRAFT" || trip.status === "ONGOING").map(trip => trip.vehicle_id)).size;

  const sendFleetSnapshot = useCallback(() => {
    const mapWindow = mapFrameRef.current?.contentWindow;
    if (!mapReadyRef.current || !mapWindow) return;
    const payload = {
      vehicles: backendVehicles.map(vehicle => ({
        vehicle_id: vehicle.vehicle_id,
        vehicle_model: vehicle.vehicle_model,
        status: vehicle.status,
        location: vehicle.location,
        telemetry: vehicle.telemetry ? {
          moving: vehicle.telemetry.moving,
          speed_kph: vehicle.telemetry.speed_kph,
          vehicle_status: vehicle.telemetry.vehicle_status,
          updated_at: vehicle.telemetry.updated_at,
        } : null,
      })),
      drivers: backendDrivers.map(driver => ({ driver_id: driver.driver_id, name: driver.name })),
      trips: backendTrips.map(trip => ({
        trip_id: trip.trip_id,
        vehicle_id: trip.vehicle_id,
        driver_id: trip.driver_id,
        status: trip.status,
        weight: trip.weight,
        pickup: trip.pickup,
        drop: trip.drop,
        stops: trip.stops,
        route_total_km: trip.route_total_km,
        geometry: trip.geometry,
        route_duration_s: trip.route_duration_s,
        eta_at: trip.eta_at,
        route_source: trip.route_source,
      })),
    };
    mapWindow.postMessage(
      { type: "WAYFINDER_BACKEND_FLEET", payload },
      new URL(simulationBaseUrl, window.location.href).origin,
    );
  }, [backendDrivers, backendTrips, backendVehicles]);

  useEffect(() => {
    sendFleetSnapshot();
  }, [sendFleetSnapshot]);

  function handleMapLoad() {
    mapReadyRef.current = true;
    sendFleetSnapshot();
  }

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
          <p>Saved vehicle locations and assigned trip routes · refreshes every five seconds</p>
        </div>
        <div className="map-actions">
          <span>{backendVehicles.length} vehicles</span>
          <span>{activeMapRouteCount} active routes</span>
          {canManageVehicles && <a className="button-secondary" href="/vehicles">Add vehicle</a>}
          {canManageTrips && <a className="button-primary" href="/trips">Plan trip</a>}
        </div>
      </div>
      <iframe ref={mapFrameRef} onLoad={handleMapLoad} className="simulation-map-frame" src={`${simulationBaseUrl}/?mode=backend`} title="Interactive fleet map showing backend vehicles and saved trip routes" referrerPolicy="strict-origin-when-cross-origin" />
      <div className="simulation-map-footer">
        <span>{role === "ADMIN" || role === "MANAGER" ? "Create a vehicle or plan a trip to update this map." : "Map access is read-only for your role."}</span>
        <span>Map data is supplied by your dashboard session.</span>
      </div>
    </section>
  </>;
}
