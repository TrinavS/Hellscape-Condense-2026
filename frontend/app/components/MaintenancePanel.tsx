"use client";

import { useEffect, useState, type FormEvent } from "react";
import { addMaintenanceRecord, getMaintenanceRecords, updateMaintenanceStatus, type BackendVehicle, type MaintenanceRecord } from "../fleetApi";
import { Badge } from "./Badge";

export function MaintenancePanel({ vehicles, canManage, notify }: { vehicles: BackendVehicle[]; canManage: boolean; notify: (message: string) => void }) {
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = async () => setRecords(await getMaintenanceRecords());

  useEffect(() => { void getMaintenanceRecords().then(setRecords).catch(err => setError(err instanceof Error ? err.message : "Could not load maintenance")); }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      await addMaintenanceRecord({ vehicle_id: String(data.get("vehicle_id")), maintenance_type: String(data.get("maintenance_type")), description: String(data.get("description")), scheduled_date: String(data.get("scheduled_date")) });
      form.reset();
      await refresh();
      notify("Maintenance scheduled");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save maintenance record");
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (record: MaintenanceRecord, status: MaintenanceRecord["status"]) => {
    try {
      await updateMaintenanceStatus(record.maintenance_id, status);
      await refresh();
      notify(`Maintenance marked ${status.toLowerCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status");
    }
  };

  return <section className="panel data-panel">
    <div className="panel-heading">
      <div>
        <div className="panel-title">Maintenance schedule</div>
        <p>{records.length} records · vehicles in progress are removed from dispatch availability</p>
      </div>
    </div>
    {canManage && <form className="table-toolbar" onSubmit={submit}>
      <select name="vehicle_id" required defaultValue=""><option value="" disabled>Select vehicle</option>{vehicles.map(vehicle => <option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>{vehicle.registration_id ? `${vehicle.registration_id} · ${vehicle.vehicle_model}` : vehicle.vehicle_model}</option>)}</select>
      <select name="maintenance_type"><option>ROUTINE</option><option>REPAIR</option><option>INSPECTION</option><option>EMERGENCY</option></select>
      <input name="description" placeholder="Work description" required />
      <input name="scheduled_date" type="date" required />
      <button className="button-primary compact" disabled={busy}>{busy ? "Saving…" : "Schedule maintenance"}</button>
    </form>}
    {error && <div className="empty-state" role="alert">{error}</div>}
    <div className="table-scroll">
      <table>
        <thead><tr><th>REGISTRATION / VEHICLE</th><th>TYPE / DESCRIPTION</th><th>SCHEDULED</th><th>STATUS</th><th style={{ textAlign: "right" }}>ACTION</th></tr></thead>
        <tbody>{records.map(record => <tr key={record.maintenance_id}>
          <td>
            <strong className={record.vehicle?.registration_id ? "registration" : undefined}>{record.vehicle?.registration_id ?? record.vehicle?.vehicle_model ?? record.vehicle_id}</strong>
            {record.vehicle?.registration_id && record.vehicle.vehicle_model && <div className="muted-text" style={{ marginTop: 4 }}>{record.vehicle.vehicle_model}</div>}
          </td>
          <td><strong>{record.maintenance_type}</strong><div className="muted-text" style={{ marginTop: 4 }}>{record.description}</div></td>
          <td>{record.scheduled_date ? new Date(record.scheduled_date).toLocaleDateString() : "—"}</td>
          <td><Badge tone={record.status === "IN_PROGRESS" ? "red" : record.status === "COMPLETED" ? "teal" : "blue"}>{record.status}</Badge></td>
          <td><div className="row-actions">{canManage && record.status !== "COMPLETED" && record.status !== "CANCELLED" ? <select aria-label={`Update maintenance for ${record.vehicle?.registration_id ?? record.vehicle?.vehicle_model ?? record.vehicle_id}`} value={record.status} onChange={event => void setStatus(record, event.target.value as MaintenanceRecord["status"])}><option>SCHEDULED</option><option>IN_PROGRESS</option><option>COMPLETED</option><option>CANCELLED</option></select> : <span className="muted-text">—</span>}</div></td>
        </tr>)}</tbody>
      </table>
      {!records.length && !error && <div className="empty-state"><strong>No maintenance scheduled</strong><p>Add work to keep maintenance status visible to dispatch.</p></div>}
    </div>
  </section>;
}
