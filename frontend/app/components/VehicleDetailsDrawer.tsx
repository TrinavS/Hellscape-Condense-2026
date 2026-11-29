"use client";

import { useEffect, useRef, useState } from "react";
import type { Trip, Vehicle } from "../lib/types";
import { statusTone } from "../lib/utils";
import { Badge } from "./Badge";
import { Icon } from "./Icon";

export function VehicleDetailsDrawer({ vehicle, trips, onClose }: { vehicle: Vehicle; trips: Trip[]; onClose: () => void }) {
  const drawerRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeHandler = useRef(onClose);
  const [fillUps, setFillUps] = useState<{ id: string; date: string; fuel: string; distanceKm: number; quantity: number; amount: number; efficiency: number }[]>([]);
  closeHandler.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    try {
      const saved = JSON.parse(window.localStorage.getItem("wayfinder-costing-fillups-v1") ?? "[]") as unknown;
      if (Array.isArray(saved)) {
        setFillUps(saved.filter((item): item is { id: string; date: string; fuel: string; distanceKm: number; quantity: number; amount: number; efficiency: number } => Boolean(item && typeof item === "object" && (item as { vehicleId?: unknown }).vehicleId === vehicle.id && typeof (item as { id?: unknown }).id === "string" && typeof (item as { date?: unknown }).date === "string" && typeof (item as { fuel?: unknown }).fuel === "string" && ["distanceKm", "quantity", "amount", "efficiency"].every(key => typeof (item as Record<string, unknown>)[key] === "number" && Number.isFinite((item as Record<string, number>)[key])))).slice(0, 5));
      }
    } catch { setFillUps([]); }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeHandler.current(); return; }
      if (event.key === "Tab") {
        const focusable = drawerRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) { event.preventDefault(); return; }
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previousFocus?.focus(); };
  }, [vehicle.id]);

  const recentTrips = [...trips].filter(trip => trip.vehicle === vehicle.name).sort((a, b) => b.serviceDate.localeCompare(a.serviceDate)).slice(0, 4);
  const money = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

  return <div className="drawer-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="vehicle-drawer" role="dialog" aria-modal="true" aria-labelledby="vehicle-drawer-title" ref={drawerRef}>
      <header className="vehicle-drawer-head">
        <div>
          <span className="eyebrow"><span className="eyebrow-line" />VEHICLE DETAILS</span>
          <h2 id="vehicle-drawer-title">{vehicle.name}</h2>
          <p>{vehicle.id} · {vehicle.plate}</p>
        </div>
        <button ref={closeRef} type="button" className="icon-button" onClick={onClose} aria-label="Close vehicle details"><Icon name="close" /></button>
      </header>
      <div className="vehicle-drawer-content">
        <section className="vehicle-detail-card">
          <div className="vehicle-detail-top">
            <span className="vehicle-cell-icon"><Icon name="truck" size={19} /></span>
            <span><strong>{vehicle.model}</strong><small>{vehicle.capacity} max capacity</small></span>
            <Badge tone={statusTone(vehicle.status)}>{vehicle.status}</Badge>
          </div>
          <div className="vehicle-level-row"><span>{vehicle.fuel === "EV" ? "Battery" : `${vehicle.fuel} level`}</span><strong>{vehicle.level == null ? "Not reported" : `${vehicle.level}%`}</strong></div>
          <div className="vehicle-level-track"><span style={{ width: `${vehicle.level ?? 0}%` }} /></div>
          <dl>
            <div><dt>Required licence</dt><dd>{vehicle.requiredLicenseType ?? (vehicle.backendManaged ? "HMV" : "Not reported")}</dd></div>
            <div><dt>Assigned driver</dt><dd>{vehicle.driver}</dd></div>
            <div><dt>Current route</dt><dd>{vehicle.route}</dd></div>
            <div><dt>Powertrain</dt><dd>{vehicle.fuel}</dd></div>
          </dl>
        </section>
        <section className="vehicle-drawer-section">
          <div className="vehicle-section-heading"><h3>Recent trips</h3><span>{recentTrips.length}</span></div>
          {recentTrips.length ? <div className="vehicle-history-list">{recentTrips.map(trip => <article key={trip.id}>
            <span className="vehicle-history-icon"><Icon name="route" size={15} /></span>
            <div><strong>{trip.route}</strong><small>{trip.id} · {trip.eta}</small></div>
            <Badge tone={statusTone(trip.status)}>{trip.status}</Badge>
          </article>)}</div> : <div className="drawer-empty-state"><strong>No trips for this vehicle</strong><p>Assigned trips will show here.</p></div>}
        </section>
        <section className="vehicle-drawer-section">
          <div className="vehicle-section-heading"><h3>Fuel and charge history</h3><span>{fillUps.length}</span></div>
          {fillUps.length ? <div className="vehicle-history-list">{fillUps.map(entry => <article key={entry.id}>
            <span className="vehicle-history-icon"><Icon name="fuel" size={15} /></span>
            <div><strong>{entry.date} · {money(entry.amount)}</strong><small>{entry.distanceKm.toLocaleString("en-IN")} km · {entry.quantity} {entry.fuel === "EV" ? "kWh" : entry.fuel === "CNG" ? "kg" : "L"} · {entry.efficiency.toFixed(2)} km per unit</small></div>
          </article>)}</div> : <div className="drawer-empty-state"><strong>No fill-ups recorded</strong><p>Log a refuel or charge in Costing to build this history.</p></div>}
        </section>
      </div>
      <footer className="vehicle-drawer-footer"><span>Vehicle data shown from this demo workspace.</span><button className="button-secondary" type="button" onClick={onClose}>Done</button></footer>
    </section>
  </div>;
}
