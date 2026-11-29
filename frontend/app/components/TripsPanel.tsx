"use client";

import { useState } from "react";
import { downloadCsv } from "../csv";
import type { Trip } from "../lib/types";
import { statusTone } from "../lib/utils";
import { Badge } from "./Badge";
import { TableToolbar } from "./TableToolbar";

export function TripsPanel({
  trips, query, setQuery, filter, setFilter, engineReady, canManage, onLifecycle,
}: {
  trips: Trip[];
  query: string;
  setQuery: (s: string) => void;
  filter: string;
  setFilter: (s: string) => void;
  engineReady: boolean | null;
  canManage: boolean;
  onLifecycle: (id: string, action: "start" | "complete") => Promise<void>;
}) {
  const [tab, setTab] = useState("Current");
  const [sortKey, setSortKey] = useState<"vehicle" | "route" | "driver" | "status" | "eta" | "distance">("eta");
  const [sortAsc, setSortAsc] = useState(true);
  const currentCount = trips.filter(trip => trip.status !== "Completed").length;
  const completedCount = trips.filter(trip => trip.status === "Completed").length;
  const inProgressCount = trips.filter(trip => trip.status === "In progress").length;
  const scheduledCount = trips.filter(trip => trip.status === "Scheduled").length;
  const rows = trips.filter(t => tab === "Current" ? t.status !== "Completed" : t.status === "Completed").sort((a, b) => {
    const sortableValue = (trip: Trip) => {
      if (sortKey === "distance") return Number.parseFloat(trip.distance.replace(/,/g, "")) || 0;
      if (sortKey === "eta") {
        const match = trip.eta.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        if (!match) return Number.MAX_SAFE_INTEGER;
        const hour = Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
        return hour * 60 + Number(match[2]);
      }
      return trip[sortKey].toLowerCase();
    };
    const left = sortableValue(a);
    const right = sortableValue(b);
    return (typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right))) * (sortAsc ? 1 : -1);
  });
  const changeSort = (key: typeof sortKey) => { if (sortKey === key) setSortAsc(value => !value); else { setSortKey(key); setSortAsc(true); } };
  const exportTrips = () => downloadCsv("wayfinder-trips.csv", ["Trip ID", "Vehicle", "Route", "Driver", "Status", "ETA", "Distance", "Fuel or battery level", "Date"], rows.map(t => [t.id, t.vehicle, t.route, t.driver, t.status, t.eta, t.distance, t.fuel, t.serviceDate]));
  const sortableHeader = (label: string, key: typeof sortKey) => <th aria-sort={sortKey === key ? (sortAsc ? "ascending" : "descending") : "none"}><button className="sort-button" onClick={() => changeSort(key)}>{label}<span aria-hidden="true">{sortKey === key ? (sortAsc ? "↑" : "↓") : "↕"}</span></button></th>;

  return <section className="panel data-panel">
    <div className="panel-heading">
      <div>
        <div className="panel-title">Trip management</div>
        <p>Track saved assignments · C++ engine {engineReady === null ? "checking" : engineReady ? "connected" : "unavailable"}</p>
      </div>
      <div className="trip-kpis"><span><i />{inProgressCount} in progress</span><span><i />{scheduledCount} scheduled</span></div>
    </div>
    <div className="trip-tabs" role="tablist" aria-label="Trip view">
      <button role="tab" aria-selected={tab === "Current"} className={tab === "Current" ? "selected" : ""} onClick={() => setTab("Current")}>Current <span>{currentCount}</span></button>
      <button role="tab" aria-selected={tab === "History"} className={tab === "History" ? "selected" : ""} onClick={() => setTab("History")}>History <span>{completedCount}</span></button>
    </div>
    <TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses", "In progress", "Scheduled", "Completed"]} action={<button className="button-secondary compact" onClick={exportTrips}>Export CSV</button>} />
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>TRIP ID</th>{sortableHeader("VEHICLE", "vehicle")}{sortableHeader("ROUTE", "route")}{sortableHeader("DRIVER", "driver")}{sortableHeader("STATUS", "status")}{sortableHeader("ETA", "eta")}{sortableHeader("DISTANCE", "distance")}<th>FUEL</th>{canManage && <th style={{ textAlign: "right" }}>OPERATOR</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(t => <tr key={t.id}>
            <td><strong>{t.id}</strong></td>
            <td>{t.vehicle}</td>
            <td><span className="route-text">{t.route}</span></td>
            <td>{t.driver}</td>
            <td><Badge tone={statusTone(t.status)}>{t.status}</Badge></td>
            <td>{t.eta}</td>
            <td>{t.distance}</td>
            <td><div className="fuel-cell"><span className={`fuel-track ${parseInt(t.fuel) < 25 ? "fuel-low" : ""}`}><i style={{ width: t.fuel }} /></span>{t.fuel}</div></td>
            {canManage && <td><div className="row-actions">{t.status === "Scheduled" ? <button className="button-secondary compact" onClick={() => void onLifecycle(t.id, "start")}>Start</button> : t.status === "In progress" ? <button className="button-secondary compact" onClick={() => void onLifecycle(t.id, "complete")}>Complete</button> : <span className="muted-text">—</span>}</div></td>}
          </tr>)}
        </tbody>
      </table>
      {!rows.length && <div className="empty-state"><strong>{trips.length ? "No trips match these filters" : "No trip records yet"}</strong><p>{trips.length ? "Try changing the search, status or trip tab." : "Add a trip to start tracking a scheduled delivery."}</p>{trips.length > 0 && <button className="button-secondary" onClick={() => { setQuery(""); setFilter("All statuses"); setTab("Current"); }}>Clear search and filters</button>}</div>}
    </div>
    <div className="table-pagination"><span>Showing <strong>{rows.length}</strong> trips</span><div><button disabled aria-label="Previous page">← Previous</button><button disabled aria-label="Next page">Next →</button></div></div>
  </section>;
}
