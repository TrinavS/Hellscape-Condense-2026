"use client";

import { downloadCsv } from "../csv";
import type { Vehicle } from "../lib/types";
import { statusTone } from "../lib/utils";
import { Badge } from "./Badge";
import { Icon } from "./Icon";
import { TableToolbar } from "./TableToolbar";

export function FleetTable({
  vehicles, onView, onSelectVehicle, onRemove, canManage, standalone = false, query = "", setQuery = () => {}, filter = "All statuses", setFilter = () => {}, sort = () => {}, sortAsc = true,
}: {
  vehicles: Vehicle[];
  onView: () => void;
  onSelectVehicle: (v: Vehicle) => void;
  onRemove: (v: Vehicle) => void;
  canManage: boolean;
  standalone?: boolean;
  query?: string;
  setQuery?: (s: string) => void;
  filter?: string;
  setFilter?: (s: string) => void;
  sort?: () => void;
  sortAsc?: boolean;
}) {
  const exportVehicles = () => downloadCsv("wayfinder-vehicles.csv", ["Vehicle ID", "Name", "Model", "Registration ID", "Status", "Powertrain", "Fuel or battery level", "Capacity", "Driver", "Route"], vehicles.map(v => [v.id, v.name, v.model, v.plate, v.status, v.fuel, v.level == null ? "Not reported" : `${v.level}%`, v.capacity, v.driver, v.route]));
  const toolbarActions = <div className="table-actions">
    {standalone && <button className="button-secondary compact" onClick={exportVehicles}>Export CSV</button>}
    {standalone && canManage && <button className="button-primary compact" onClick={onView}><Icon name="plus" size={16} />Add vehicle</button>}
  </div>;

  return <section className={`panel fleet-panel ${standalone ? "standalone-table" : ""}`}>
    <div className="panel-heading">
      <div>
        <div className="panel-title">{standalone ? "Vehicle directory" : "Fleet overview"}</div>
        <p>{standalone ? `${vehicles.length} vehicles shown` : "A snapshot of your active vehicles"}</p>
      </div>
      {!standalone && <button className="subtle-button" onClick={onView}>All vehicles <Icon name="arrow" size={15} /></button>}
    </div>
    {standalone && <TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses", "Available", "On trip", "Maintenance"]} action={toolbarActions} placeholder="Search vehicles by name, model or ID..." />}
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>VEHICLE / MODEL</th>
            <th>VEHICLE ID</th>
            <th>REGISTRATION ID</th>
            <th aria-sort={sortAsc ? "ascending" : "descending"}>
              <button className="sort-button" aria-label={`Sort vehicles by name ${sortAsc ? "descending" : "ascending"}`} onClick={sort}>
                VEHICLE NAME <span aria-hidden="true">{sortAsc ? "↑" : "↓"}</span>
              </button>
            </th>
            <th>STATUS</th>
            <th>FUEL / CHARGE</th>
            <th>CAPACITY</th>
            <th style={{ textAlign: "right" }}>ACTIONS</th>
          </tr>
        </thead>
        <tbody>
          {vehicles.map(v => <tr key={v.id}>
            <td>
              <div className="vehicle-cell">
                <span className={`vehicle-cell-icon ${v.fuel === "EV" ? "ev-icon" : ""}`}><Icon name="truck" size={17} /></span>
                <span><strong>{v.model}</strong></span>
              </div>
            </td>
            <td style={{ fontFamily: "monospace", fontSize: 12, whiteSpace: "nowrap" }}>{v.id}</td>
            <td className="registration">{v.plate}</td>
            <td><button className="details-link" onClick={() => onSelectVehicle(v)} aria-label={`View details for ${v.name}`}>{v.name}</button></td>
            <td><Badge tone={statusTone(v.status)}>{v.status}</Badge></td>
            <td>
              <div className="fuel-cell">
                <span className={`fuel-track ${v.level != null && v.level < 25 ? "fuel-low" : ""}`}><i style={{ width: `${v.level ?? 0}%` }} /></span>
                <span>{v.fuel === "EV" ? "Battery" : v.fuel} · {v.level == null ? "Not reported" : `${v.level}%`}</span>
              </div>
            </td>
            <td>{v.capacity}</td>
            <td>
              <div className="row-actions">
                <button className="button-secondary compact" aria-label={`View details for ${v.name}`} onClick={() => onSelectVehicle(v)}>Details</button>
                {canManage && <button className="button-secondary compact danger-button" aria-label={`Remove ${v.name}`} onClick={() => onRemove(v)}>Remove</button>}
              </div>
            </td>
          </tr>)}
        </tbody>
      </table>
      {vehicles.length === 0 && <div className="empty-state">
        <span><Icon name="search" /></span>
        <strong>No vehicles match these filters</strong>
        <p>Change the search phrase or choose a different status.</p>
        <button className="button-secondary" onClick={() => { setQuery(""); setFilter("All statuses"); }}>Clear search and filters</button>
      </div>}
    </div>
    <div className="table-pagination">
      <span>Showing <strong>{vehicles.length}</strong> vehicles</span>
      <div>
        <button disabled aria-label="Previous page">← Previous</button>
        <button disabled aria-label="Next page">Next →</button>
      </div>
    </div>
  </section>;
}
