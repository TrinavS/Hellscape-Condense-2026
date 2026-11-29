"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
import { TripsPanel } from "../components/TripsPanel";
import { backendRequest, getDispatchRequests, getTrips, getVehicles, updateTripLifecycle, type AssignmentResponse } from "../fleetApi";
import { toTrip, toVehicle } from "../lib/utils";
import { useFleet } from "../providers/FleetProvider";

export default function TripsPage() {
  const { vehicles, drivers, trips, backendTrips, setTrips, setBackendTrips, setBackendVehicles, setVehicles, setDispatchRequests, engineReady, setEngineReady, canManageTrips, notify } = useFleet();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const [modalOpen, setModalOpen] = useState(false);

  const filteredTrips = useMemo(() => trips.filter(t => `${t.id} ${t.vehicle} ${t.driver} ${t.route}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || t.status === filter)), [trips, query, filter]);

  async function addTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const requestId = window.crypto.randomUUID();
    const payload = {
      request_id: requestId,
      weight: Number(data.get("weight")),
      pickup: { place: String(data.get("pickup_place") || "").trim() },
      drop: { place: String(data.get("drop_place") || "").trim() },
      priority: String(data.get("priority") || "MEDIUM"),
    };
    try {
      const result = await backendRequest<AssignmentResponse>("api/trip/assign?reserve=true", { method: "POST", body: JSON.stringify(payload) });
      const assignment = result.assignments[0];
      const assignedVehicle = vehicles.find(vehicle => vehicle.id === assignment?.vehicle_id);
      const assignedDriver = drivers.find(driver => driver.id === assignment?.driver_id);
      const route = result.routes.find(item => item.vehicle_id === assignment?.vehicle_id);
      const tripId = result.trip_ids[0];
      if (!result.reserved || !tripId) throw new Error("The engine assigned a vehicle but did not save a trip record.");
      const newTrip = {
        id: tripId,
        vehicle: assignedVehicle?.name ?? assignment.vehicle_id,
        route: `${payload.pickup.place} → ${payload.drop.place}`,
        driver: assignedDriver?.name ?? assignment.driver_id,
        status: "Scheduled" as const,
        eta: "To be confirmed",
        distance: `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(route?.total_km ?? 0)} km`,
        fuel: assignedVehicle?.level == null ? "—" : `${assignedVehicle.level}%`,
        serviceDate: new Date().toISOString().slice(0, 10),
      };
      setTrips(prev => [newTrip, ...prev]);
      setEngineReady(true);
      try {
        const savedTrips = await getTrips();
        setBackendTrips(savedTrips);
        setTrips(savedTrips.map(trip => toTrip(trip, vehicles, drivers)));
      } catch { /* assignment response already has saved trip id */ }
      setModalOpen(false); setQuery(""); setFilter("All statuses");
      notify(`Trip assigned to ${newTrip.vehicle} with ${newTrip.driver}`);
    } catch (error) {
      notify(`Could not assign trip: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />OPERATIONS</div>
        <h1>Trips</h1>
        <p>Manage your trips across the Northstar network.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
        {canManageTrips && <button className="button-primary" onClick={() => setModalOpen(true)}><Icon name="plus" size={17} />Add trip</button>}
      </div>
    </div>

    <TripsPanel
      trips={filteredTrips}
      query={query}
      setQuery={setQuery}
      filter={filter}
      setFilter={setFilter}
      engineReady={engineReady}
      canManage={canManageTrips}
      onLifecycle={async (id, action) => {
        await updateTripLifecycle(id, action);
        const [savedTrips, requests, vehiclesResult] = await Promise.all([getTrips(), getDispatchRequests(), getVehicles()]);
        setBackendTrips(savedTrips);
        setTrips(savedTrips.map(trip => toTrip(trip, vehiclesResult.map(toVehicle), drivers)));
        setDispatchRequests(requests);
        setBackendVehicles(vehiclesResult);
        setVehicles(vehiclesResult.map(toVehicle));
        notify(action === "start" ? "Trip started" : "Trip completed; resources released");
      }}
    />

    {modalOpen && <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setModalOpen(false); }}>
      <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="trip-modal-title" onSubmit={addTrip}>
        <div className="modal-head"><div><span className="modal-icon"><Icon name="route" /></span><div><h2 id="trip-modal-title">Add a trip</h2><p>The engine will select a vehicle and compatible available driver for this load.</p></div></div><button type="button" className="icon-button" onClick={() => setModalOpen(false)} aria-label="Close dialog"><Icon name="close" /></button></div>
        <label>Load weight (kg)<input name="weight" type="number" min="0.01" step="any" placeholder="e.g. 1200" required autoFocus /></label>
        <label>Pickup place<input name="pickup_place" placeholder="e.g. Indiranagar, Bengaluru" autoComplete="street-address" required /></label>
        <label>Drop-off place<input name="drop_place" placeholder="e.g. Chennai Central" autoComplete="street-address" required /></label>
        <label>Priority<select name="priority" defaultValue="MEDIUM"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>URGENT</option></select></label>
        <div className="modal-note"><Icon name="route" size={15} /> The engine assigns one compatible available driver to each truck used for this request.</div>
        <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button className="button-primary" type="submit"><Icon name="plus" size={16} />Optimize & assign trip</button></div>
      </form>
    </div>}
  </>;
}
