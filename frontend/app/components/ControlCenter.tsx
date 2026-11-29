"use client";

import { useState, type FormEvent } from "react";
import { backendRequest } from "../fleetApi";
import type { BackendTrip, DispatchRequest } from "../fleetApi";
import { Badge } from "./Badge";
import { Icon } from "./Icon";

export function ControlCenter({
  requests, activeTrips, canDispatch, onRetry, onRequestAccepted,
}: {
  requests: DispatchRequest[];
  activeTrips: BackendTrip[];
  canDispatch: boolean;
  onRetry: (id: string) => Promise<void>;
  onRequestAccepted: () => Promise<void>;
}) {
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const blocked = requests.filter(item => item.status === "BLOCKED");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const requestId = window.crypto.randomUUID();
    try {
      await backendRequest("api/trip/requests", {
        method: "POST",
        body: JSON.stringify({
          request_id: requestId,
          weight: Number(data.get("weight")),
          pickup: { place: String(data.get("pickup_place") || "").trim() },
          drop: { place: String(data.get("drop_place") || "").trim() },
          priority: String(data.get("priority")),
        }),
      });
      form.reset();
      setShowForm(false);
      await onRequestAccepted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request could not be queued");
    } finally {
      setBusy(false);
    }
  };

  return <section className="panel data-panel" aria-label="Dispatch control center">
    <div className="panel-heading">
      <div>
        <div className="panel-title">Dispatch control center</div>
        <p>Requests are batched for automatic assignment; retry blocked work or dispatch manually from Trips.</p>
      </div>
      {canDispatch && <button className="button-primary compact" onClick={() => setShowForm(value => !value)}><Icon name="plus" size={15} />{showForm ? "Close intake" : "Queue request"}</button>}
    </div>
    {showForm && <form className="table-toolbar" onSubmit={submit}>
      <input name="weight" type="number" min="0.01" step="any" placeholder="Load kg" required />
      <input name="pickup_place" placeholder="Pickup place" required />
      <input name="drop_place" placeholder="Drop-off place" required />
      <select name="priority"><option>MEDIUM</option><option>HIGH</option><option>URGENT</option><option>LOW</option></select>
      <button className="button-primary compact" disabled={busy}>{busy ? "Queueing…" : "Submit request"}</button>
      {error && <span role="alert">{error}</span>}
    </form>}
    <div className="stats-grid">
      <article className="stat-card"><div className="stat-label">Active work</div><div className="stat-value">{activeTrips.length}</div><div className="stat-foot">Trips currently active</div></article>
      <article className="stat-card"><div className="stat-label">Upcoming assignments</div><div className="stat-value">{requests.filter(item => ["RECEIVED", "PLANNED", "ASSIGNED"].includes(item.status)).length}</div><div className="stat-foot">Queued, planning, or assigned</div></article>
      <article className="stat-card"><div className="stat-label">Blocked requests</div><div className="stat-value">{blocked.length}</div><div className="stat-foot">Review reason and retry when resources change</div></article>
      <article className="stat-card"><div className="stat-label">Fleet alerts</div><div className="stat-value">{blocked.length}</div><div className="stat-foot">Blocked dispatches need attention</div></article>
    </div>
    <div className="table-scroll">
      <table>
        <thead><tr><th>REQUEST</th><th>LOAD</th><th>PRIORITY</th><th>STATUS</th><th>ASSIGNMENT / REASON</th><th style={{ textAlign: "right" }}>OPERATOR</th></tr></thead>
        <tbody>{requests.slice(0, 10).map(item => <tr key={item.request_id}>
          <td><strong>{item.request_id.slice(0, 12)}</strong></td>
          <td>{new Intl.NumberFormat("en-IN").format(item.weight)} kg</td>
          <td>{item.priority}</td>
          <td><Badge tone={item.status === "BLOCKED" ? "red" : item.status === "ACTIVE" ? "teal" : "blue"}>{item.status}</Badge></td>
          <td>{item.reason || (item.vehicle_id ? `${item.vehicle_id} · ${item.driver_id ?? "driver pending"}` : "Awaiting engine result")}</td>
          <td><div className="row-actions">{item.status === "BLOCKED" && canDispatch ? <button type="button" className="button-secondary compact" onClick={() => void onRetry(item.request_id)}>Retry</button> : item.status === "ASSIGNED" ? <span className="muted-text">Manual start available in trip operations</span> : <span className="muted-text">—</span>}</div></td>
        </tr>)}</tbody>
      </table>
      {!requests.length && <div className="empty-state"><strong>No incoming dispatch requests</strong><p>Queue a request here or submit one from the producer through Kafka.</p></div>}
    </div>
  </section>;
}
