"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Avatar } from "../components/Avatar";
import { Badge } from "../components/Badge";
import { DataPanel } from "../components/DataPanel";
import { DriverDetailsDrawer } from "../components/DriverDetailsDrawer";
import { Icon } from "../components/Icon";
import { backendRequest, deleteDriver } from "../fleetApi";
import { toDriver, statusTone } from "../lib/utils";
import type { Driver } from "../lib/types";
import { useFleet } from "../providers/FleetProvider";

export default function DriversPage() {
  const { drivers, setDrivers, setBackendDrivers, canManageDrivers, notify } = useFleet();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);

  const filteredDrivers = useMemo(() => drivers.filter(d => `${d.id} ${d.name} ${d.licence} ${d.contact}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || d.status === filter)), [drivers, query, filter]);

  async function addDriver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name") || "New driver");
    const payload = { name, contact: String(data.get("contact") || ""), license: String(data.get("licence") || ""), license_type: String(data.get("license_type") || "HMV"), experience_years: Number(data.get("experience") || 0), status: "AVAILABLE" };
    try {
      const result = await backendRequest<{ "driver Id": string }>("api/drivers/add", { method: "POST", body: JSON.stringify(payload) });
      const driver = toDriver({ driver_id: result["driver Id"], ...payload } as any);
      setDrivers(prev => [driver, ...prev]);
      setBackendDrivers(prev => [{ driver_id: result["driver Id"], ...payload } as any, ...prev]);
      setModalOpen(false); setQuery(""); setFilter("All statuses");
      notify(`${name} saved to the driver backend`);
    } catch (error) {
      notify(`Could not add driver: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }

  async function removeDriver(driver: Driver) {
    if (!driver.backendManaged) { notify("Sample drivers cannot be deleted from the backend."); return; }
    if (!window.confirm(`Delete ${driver.name} from the driver directory? This cannot be undone.`)) return;
    try {
      await deleteDriver(driver.id);
      setDrivers(previous => previous.filter(item => item.id !== driver.id));
      setBackendDrivers(previous => previous.filter(item => item.driver_id !== driver.id));
      setSelectedDriver(current => current?.id === driver.id ? null : current);
      notify(`${driver.name} deleted`);
    } catch (error) {
      notify(`Could not delete driver: ${error instanceof Error ? error.message : "backend request failed"}`);
    }
  }

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />PEOPLE</div>
        <h1>Drivers</h1>
        <p>Manage your drivers across the Northstar network.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
        {canManageDrivers && <button className="button-primary" onClick={() => setModalOpen(true)}><Icon name="plus" size={17} />Add driver</button>}
      </div>
    </div>

    <DataPanel
      title="Driver directory"
      subtitle={`${filteredDrivers.length} drivers in your fleet`}
      query={query}
      setQuery={setQuery}
      filter={filter}
      setFilter={setFilter}
      filters={["All statuses", "Available", "On trip", "On leave", "Suspended"]}
      empty={filteredDrivers.length === 0}
      onClear={() => { setQuery(""); setFilter("All statuses"); }}
      emptyTitle="No drivers match these filters"
      emptyDescription="Try a different name or status."
    >
      <table>
        <thead><tr><th>DRIVER</th><th>CONTACT</th><th>LICENCE</th><th>EXPERIENCE</th><th>FATIGUE</th><th>STATUS</th><th style={{ textAlign: "right" }}>ACTIONS</th></tr></thead>
        <tbody>{filteredDrivers.map(d => <tr key={d.id}>
          <td><div className="person-cell"><Avatar initials={d.initials} /><span><strong>{d.name}</strong><small>{d.id}</small></span></div></td>
          <td>{d.contact}</td>
          <td>{d.licence}</td>
          <td>{d.experience} years</td>
          <td><Badge tone={statusTone(d.fatigue)}>{d.fatigue}</Badge></td>
          <td><Badge tone={statusTone(d.status)}>{d.status}</Badge></td>
          <td>
            <div className="row-actions">
              <button className="button-secondary compact" onClick={() => setSelectedDriver(d)} aria-label={`Details for ${d.name}`}>Details</button>
              {canManageDrivers && <button type="button" className="button-secondary compact danger-button" onClick={() => void removeDriver(d)} aria-label={`Delete ${d.name}`}>Delete</button>}
            </div>
          </td>
        </tr>)}</tbody>
      </table>
    </DataPanel>

    {modalOpen && <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setModalOpen(false); }}>
      <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="driver-modal-title" onSubmit={addDriver}>
        <div className="modal-head"><div><span className="modal-icon"><Icon name="users" /></span><div><h2 id="driver-modal-title">Add a driver</h2><p>Add a driver to the backend directory.</p></div></div><button type="button" className="icon-button" onClick={() => setModalOpen(false)} aria-label="Close dialog"><Icon name="close" /></button></div>
        <label>Driver name<input name="name" placeholder="e.g. Meera Iyer" required autoFocus /></label>
        <div className="form-row"><label>Contact number<input name="contact" placeholder="+91 98765 43210" required /></label><label>Years of experience<input name="experience" type="number" min="0" step="1" placeholder="5" required /></label></div>
        <div className="form-row"><label>Licence type<select name="license_type" defaultValue="HMV"><option>HMV</option><option>LMV</option><option>TRANS</option><option>MCWG</option></select></label><label>Licence number<input name="licence" placeholder="KA-0120240001" required /></label></div>
        <div className="modal-note"><Icon name="users" size={15} /> Fatigue data is not provided by the driver API and will show as not reported.</div>
        <div className="modal-actions"><button type="button" className="button-secondary" onClick={() => setModalOpen(false)}>Cancel</button><button className="button-primary" type="submit"><Icon name="plus" size={16} />Add driver</button></div>
      </form>
    </div>}

    {selectedDriver && <DriverDetailsDrawer driver={selectedDriver} onClose={() => setSelectedDriver(null)} />}
  </>;
}
