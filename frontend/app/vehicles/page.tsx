"use client";

import { useMemo, useState, type FormEvent } from "react";
import { FleetTable } from "../components/FleetTable";
import { Icon } from "../components/Icon";
import { VehicleDetailsDrawer } from "../components/VehicleDetailsDrawer";
import { backendRequest, deleteVehicle } from "../fleetApi";
import { toVehicle } from "../lib/utils";
import type { Vehicle } from "../lib/types";
import { useFleet } from "../providers/FleetProvider";

export default function VehiclesPage() {
  const { vehicles, drivers, trips, setVehicles, setBackendVehicles, canManageVehicles, notify } = useFleet();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const [sortAsc, setSortAsc] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);

  const filteredVehicles = useMemo(() => vehicles.filter(v => `${v.id} ${v.name} ${v.model} ${v.plate}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || v.status === filter)).sort((a, b) => sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)), [vehicles, query, filter, sortAsc]);

  async function addVehicle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("model") || "New fleet vehicle");
    const registrationId = String(data.get("registration_id") || "").trim().toUpperCase();
    const fuelType = String(data.get("fuel_type") || "DIESEL");
    const requiredLicenseType = String(data.get("required_license_type") || "HMV");
    const status = String(data.get("status") || "AVAILABLE");
    const maxCapacity = Number(data.get("capacity"));
    const place = String(data.get("place") || "").trim();
    try {
      const result = await backendRequest<{ vehicle_id: string; registration_id: string; location: { lat: number; lon: number } }>("api/vehicle/add", {
        method: "POST",
        body: JSON.stringify({ vehicle_model: name, registration_id: registrationId, max_capacity: maxCapacity, status, fuel_type: fuelType, required_license_type: requiredLicenseType, place }),
      });
      const vehicle = toVehicle({ vehicle_id: result.vehicle_id, vehicle_model: name, registration_id: result.registration_id, max_capacity: maxCapacity, status, fuel_type: fuelType, required_license_type: requiredLicenseType } as any);
      setVehicles(prev => [...prev, vehicle]);
      setBackendVehicles(prev => [...prev, { vehicle_id: result.vehicle_id, vehicle_model: name, registration_id: result.registration_id, max_capacity: maxCapacity, status, fuel_type: fuelType, required_license_type: requiredLicenseType, location: result.location }]);
      setModalOpen(false); setQuery(""); setFilter("All statuses");
      notify(`${name} saved to the fleet backend`);
    } catch (error) {
      notify(`Could not add vehicle: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }

  async function removeVehicle(vehicle: Vehicle) {
    if (!vehicle.backendManaged) { notify("Sample vehicles cannot be deleted from the backend."); return; }
    if (!window.confirm(`Delete ${vehicle.name} from the fleet? This cannot be undone.`)) return;
    try {
      await deleteVehicle(vehicle.id);
      setVehicles(prev => prev.filter(v => v.id !== vehicle.id));
      setBackendVehicles(prev => prev.filter(v => v.vehicle_id !== vehicle.id));
      setSelectedVehicle(current => current?.id === vehicle.id ? null : current);
      notify(`${vehicle.name} deleted`);
    } catch (error) {
      notify(`Could not delete vehicle: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />FLEET</div>
        <h1>Vehicles</h1>
        <p>Manage your vehicles across the Northstar network.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
        {canManageVehicles && <button className="button-primary" onClick={() => setModalOpen(true)}><Icon name="plus" size={17} />Add vehicle</button>}
      </div>
    </div>

    <FleetTable
      vehicles={filteredVehicles}
      onView={() => setModalOpen(true)}
      onSelectVehicle={setSelectedVehicle}
      onRemove={v => void removeVehicle(v)}
      canManage={canManageVehicles}
      standalone
      query={query}
      setQuery={setQuery}
      filter={filter}
      setFilter={setFilter}
      sort={() => setSortAsc(v => !v)}
      sortAsc={sortAsc}
    />

    {modalOpen && <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setModalOpen(false); }}>
      <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="vehicle-modal-title" onSubmit={addVehicle}>
        <div className="modal-head"><div><span className="modal-icon"><Icon name="truck" /></span><div><h2 id="vehicle-modal-title">Add a vehicle</h2><p>Save a vehicle using the backend fleet fields.</p></div></div><button type="button" className="icon-button" onClick={() => setModalOpen(false)} aria-label="Close dialog"><Icon name="close" /></button></div>
        <label>Vehicle model<input name="model" placeholder="e.g. Tata Prima 5530.S" required autoFocus /></label>
        <label>Registration ID<input name="registration_id" placeholder="e.g. MH 02 AB 1234" required /></label>
        <div className="form-row"><label>Max capacity (kg)<input name="capacity" type="number" min="1" step="1" placeholder="e.g. 16000" required /></label><label>Fuel type<select name="fuel_type" defaultValue="DIESEL"><option value="DIESEL">Diesel</option><option value="PETROL">Petrol</option><option value="CNG">CNG</option><option value="EV">Electric</option></select></label></div>
        <div className="form-row"><label>Required driver licence<select name="required_license_type" defaultValue="HMV"><option value="LMV">LMV</option><option value="HMV">HMV</option><option value="TRANS">TRANS</option><option value="MCWG">MCWG</option></select></label><label>Status<select name="status" defaultValue="AVAILABLE"><option value="AVAILABLE">Available</option><option value="ON_DELIVERY">On delivery</option><option value="MAINTENANCE">Maintenance</option></select></label></div>
        <label>Location / place<input name="place" placeholder="e.g. Andheri, Mumbai" required /></label>
        <div className="modal-note"><Icon name="pin" size={15} /> The backend geocodes this place and saves the registration ID with the vehicle.</div>
        <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button className="button-primary" type="submit"><Icon name="plus" size={16} />Add vehicle</button></div>
      </form>
    </div>}

    {selectedVehicle && <VehicleDetailsDrawer vehicle={selectedVehicle} trips={trips} onClose={() => setSelectedVehicle(null)} />}
  </>;
}
