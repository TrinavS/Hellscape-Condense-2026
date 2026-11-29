"use client";

import { useEffect, useRef, useState } from "react";
import { getFleetPerformance, type FatigueDriverSummary, type FleetPerformance, type OverviewInsights } from "../fleetApi";
import type { InsightKind, Section } from "../lib/types";
import { Badge } from "./Badge";
import { Icon } from "./Icon";

type FatigueAction = "start_break" | "end_break" | "end_shift";

function formatMinutes(value: number | null) {
  if (value == null) return "Not reported";
  const minutes = Math.max(0, Math.round(value));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

function formatTimestamp(value: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function fatigueTone(driver: FatigueDriverSummary) {
  return driver.fatigue_level === "HIGH" ? "danger" : driver.fatigue_level === "MEDIUM" ? "warning" : "normal";
}

export function InsightModal({ kind, onClose, onNavigate, overviewInsights, insightsLoading, insightsError, canManageDrivers, onFatigueAction }: {
  kind: InsightKind;
  onClose: () => void;
  onNavigate: (section: Section) => void;
  overviewInsights: OverviewInsights | null;
  insightsLoading: boolean;
  insightsError: string | null;
  canManageDrivers: boolean;
  onFatigueAction: (driverId: string, action: FatigueAction) => Promise<void>;
}) {
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [chart, setChart] = useState<"utilisation" | "trips">("utilisation");
  const [performance, setPerformance] = useState<FleetPerformance | null>(null);
  const [performanceLoading, setPerformanceLoading] = useState(true);
  const [performanceError, setPerformanceError] = useState<string | null>(null);
  const [fatigueActionDriver, setFatigueActionDriver] = useState<string | null>(null);
  const [fatigueActionError, setFatigueActionError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeHandler = useRef(onClose);
  closeHandler.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeHandler.current(); return; }
      if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])');
        if (!focusable?.length) { event.preventDefault(); return; }
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previousFocus?.focus(); };
  }, []);

  useEffect(() => {
    if (kind !== "utilisation") return;
    let active = true;
    setPerformance(null);
    setPerformanceError(null);
    setPerformanceLoading(true);
    getFleetPerformance(chart, range === "7d" ? 7 : 30).then(result => {
      if (active) setPerformance(result);
    }).catch(error => {
      if (active) setPerformanceError(error instanceof Error ? error.message : "Dashboard request failed");
    }).finally(() => {
      if (active) setPerformanceLoading(false);
    });
    return () => { active = false; };
  }, [kind, chart, range]);

  const series = performance?.data ?? [];
  const maxTripValue = Math.max(1, ...series.map(point => point.value));
  const chartStep = 264 / Math.max(1, series.length);
  const chartBarWidth = Math.min(18, chartStep * .62);
  const chartPoints = series.map((point, index) => `${18 + index * (264 / Math.max(1, series.length - 1))},${150 - point.value * 1.2}`).join(" ");
  const averageLabel = performance ? (chart === "utilisation" ? `${performance.average.toFixed(1)}%` : performance.average.toFixed(1)) : "—";
  const changeLabel = performance?.change_percent == null ? "No prior period data" : `${performance.change_percent >= 0 ? "↑" : "↓"} ${Math.abs(performance.change_percent).toFixed(1)}% vs prior period`;
  const healthyMin = performance?.healthy_range?.min ?? 65;
  const healthyMax = performance?.healthy_range?.max ?? 85;
  const healthyTop = 150 - healthyMax * 1.2;
  const healthyHeight = (healthyMax - healthyMin) * 1.2;
  const performanceErrorMessage = performanceError?.includes("(404)")
    ? "The dashboard route returned 404. The Flask app must register dashboard_bp before this data is available."
    : performanceError;
  const dateLabel = (value: string) => {
    const date = new Date(`${value}T00:00:00`);
    return range === "7d" ? date.toLocaleDateString("en-IN", { weekday: "short" }).slice(0, 1) : String(date.getDate());
  };
  const fatigueSummary = overviewInsights?.fatigue.summary;
  const fatigueDrivers = overviewInsights?.fatigue.drivers.filter(driver => driver.data_reported && driver.shift_active) ?? [];
  const fatigueTotal = fatigueSummary?.active_count ?? 0;
  const fatigueLowLength = fatigueTotal ? 270 * (fatigueSummary?.low_count ?? 0) / fatigueTotal : 0;
  const fatigueMediumLength = fatigueTotal ? 270 * (fatigueSummary?.medium_count ?? 0) / fatigueTotal : 0;
  const fatigueHighLength = fatigueTotal ? 270 * (fatigueSummary?.high_count ?? 0) / fatigueTotal : 0;
  const reportedFuelVehicles = overviewInsights?.fuel_watchlist.reported_vehicle_count ?? 0;
  const unreportedFuelVehicles = overviewInsights?.fuel_watchlist.unreported_vehicle_count ?? 0;
  const handleFatigueAction = async (driverId: string, action: FatigueAction) => {
    setFatigueActionDriver(driverId);
    setFatigueActionError(null);
    try {
      await onFatigueAction(driverId, action);
    } catch (error) {
      setFatigueActionError(error instanceof Error ? error.message : "Could not update the driver shift.");
    } finally {
      setFatigueActionDriver(null);
    }
  };
  const insightTitle = { utilisation: "Fleet performance", fatigue: "Driver fatigue watch", fuel: "Low fuel & battery", alerts: "Active fleet alerts" }[kind];
  const insightDescription = {
    utilisation: "Historical fleet metrics from the dashboard API.",
    fatigue: "Driving intervals and logged breaks feed an explainable fatigue estimate.",
    fuel: "Latest vehicle telemetry for fuel and battery levels.",
    alerts: "Current fleet conditions that need attention.",
  }[kind];

  return <div className="modal-backdrop insight-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal-card insight-modal" role="dialog" aria-modal="true" aria-labelledby="insight-title" ref={dialogRef}>
      <header className="insight-head">
        <div><span className="eyebrow"><span className="eyebrow-line" />FLEET INSIGHTS</span><h2 id="insight-title">{insightTitle}</h2><p>{insightDescription}</p></div>
        <button ref={closeRef} className="icon-button" aria-label="Close insights" onClick={onClose}><Icon name="close" /></button>
      </header>
      {kind === "utilisation" && <>
        <div className="insight-controls">
          <div className="insight-tabs"><button className={chart === "utilisation" ? "chosen" : ""} aria-pressed={chart === "utilisation"} onClick={() => setChart("utilisation")}>Utilisation</button><button className={chart === "trips" ? "chosen" : ""} aria-pressed={chart === "trips"} onClick={() => setChart("trips")}>Trips per day</button></div>
          <div className="insight-tabs range-tabs"><button className={range === "7d" ? "chosen" : ""} aria-pressed={range === "7d"} onClick={() => setRange("7d")}>7 days</button><button className={range === "30d" ? "chosen" : ""} aria-pressed={range === "30d"} onClick={() => setRange("30d")}>30 days</button></div>
        </div>
        {performance && <div className="chart-summary"><strong>{averageLabel}</strong><span>{chart === "utilisation" ? "average fleet utilisation" : "average trips started per day"}</span><Badge tone="blue">{changeLabel}</Badge></div>}
        {performanceLoading && <div className="dashboard-data-state" role="status"><strong>Loading fleet history</strong><span>Fetching the selected range from the dashboard API.</span></div>}
        {performanceErrorMessage && <div className="dashboard-data-state" role="alert"><strong>Dashboard data unavailable</strong><span>{performanceErrorMessage}</span></div>}
        {!performanceLoading && !performanceError && performance && <div className="trend-chart">{chart === "utilisation" ? <svg viewBox="0 0 300 170" role="img" aria-label={`Fleet utilisation over ${range}`}><rect x="18" y={healthyTop} width="264" height={healthyHeight} rx="4" fill="rgba(36,123,160,.20)" /><line x1="18" y1={healthyTop} x2="282" y2={healthyTop} stroke="#247ba0" strokeDasharray="4 4" /><line x1="18" y1={healthyTop + healthyHeight} x2="282" y2={healthyTop + healthyHeight} stroke="#247ba0" strokeDasharray="4 4" /><polyline points={chartPoints} fill="none" stroke="#247ba0" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />{series.map((point, index) => <circle key={point.date} cx={18 + index * (264 / Math.max(1, series.length - 1))} cy={150 - point.value * 1.2} r="2.5" fill="#fff" stroke="#247ba0" strokeWidth="2" />)}<text x="20" y={healthyTop - 6}>{healthyMax}%</text><text x="20" y={healthyTop + healthyHeight + 13}>{healthyMin}%</text></svg> : <svg viewBox="0 0 300 170" role="img" aria-label={`Trips started per day over ${range}`}><line x1="18" y1="142" x2="282" y2="142" stroke="#fff" strokeOpacity=".35" />{series.map((point, index) => { const height = point.value > 0 ? Math.max(2, point.value / maxTripValue * 108) : 0; const x = 18 + index * chartStep + (chartStep - chartBarWidth) / 2; const showDate = range === "7d" || index % 5 === 0 || index === series.length - 1; return <g key={point.date}><rect x={x} y={142 - height} width={chartBarWidth} height={height} rx="3" fill="#247ba0" /><text x={x + chartBarWidth / 2} y="158" textAnchor="middle">{showDate ? dateLabel(point.date) : ""}</text></g>; })}</svg>}</div>}
        {performance && <div className="chart-legend"><span><i /> {chart === "utilisation" ? "Fleet utilisation" : "Trips started"}</span>{chart === "utilisation" && <span><i className="band-key" /> Healthy range {healthyMin}–{healthyMax}%</span>}<button onClick={() => { onClose(); onNavigate("Vehicles"); }}>View vehicles <Icon name="arrow" size={13} /></button></div>}
      </>}
      {kind === "fatigue" && <>
        {insightsLoading && <div className="dashboard-data-state" role="status"><strong>Loading driver timing</strong><span>Reading trips, telemetry and recorded breaks.</span></div>}
        {!insightsLoading && (insightsError || !overviewInsights) && <div className="dashboard-data-state" role="alert"><strong>Fatigue data unavailable</strong><span>{insightsError || "The backend did not return fatigue data."}</span></div>}
        {!insightsLoading && !insightsError && overviewInsights && <>
          {fatigueTotal > 0 ? <div className="insight-split">
            <div className="fatigue-donut">
              <svg viewBox="0 0 120 120" role="img" aria-label={`Fatigue levels: ${fatigueSummary?.low_count ?? 0} low, ${fatigueSummary?.medium_count ?? 0} medium, ${fatigueSummary?.high_count ?? 0} high`}>
                <circle cx="60" cy="60" r="43" fill="none" stroke="rgba(128,128,128,.2)" strokeWidth="15" />
                <circle cx="60" cy="60" r="43" fill="none" stroke="#247ba0" strokeWidth="15" strokeDasharray={`${fatigueLowLength} 270`} strokeDashoffset="0" />
                <circle cx="60" cy="60" r="43" fill="none" stroke="#d59742" strokeWidth="15" strokeDasharray={`${fatigueMediumLength} 270`} strokeDashoffset={`${-fatigueLowLength}`} />
                <circle cx="60" cy="60" r="43" fill="none" stroke="#e45d5d" strokeWidth="15" strokeDasharray={`${fatigueHighLength} 270`} strokeDashoffset={`${-(fatigueLowLength + fatigueMediumLength)}`} />
              </svg>
              <strong>{fatigueTotal}</strong><small>active shifts</small>
            </div>
            <div className="fatigue-list">
              <div className="insight-list-title">Driver shift summaries</div>
              {fatigueDrivers.map(driver => <div className="fatigue-row" key={driver.driver_id}>
                <div className="fatigue-driver-heading"><strong>{driver.driver_name}</strong><Badge tone={driver.fatigue_level === "HIGH" ? "red" : driver.fatigue_level === "MEDIUM" ? "amber" : "teal"}>{driver.fatigue_level} · {driver.fatigue_score}/100</Badge></div>
                <span>{driver.on_break ? "On recorded break" : driver.is_driving ? "Driving" : driver.shift_active ? "Shift active · not moving" : "Shift ended"} · {formatMinutes(driver.continuous_driving_minutes)} continuous · {formatMinutes(driver.total_driving_minutes)} shift driving</span>
                <span>{driver.break_count ?? 0} breaks · {formatMinutes(driver.total_break_minutes)} total · last ended {formatTimestamp(driver.last_break_ended_at)}</span>
                {driver.trip_active && <span>Complete active trip before ending this shift.</span>}
                <div className="fatigue-track"><i className={fatigueTone(driver)} style={{ width: `${Math.max(0, Math.min(100, driver.fatigue_score ?? 0))}%` }} /></div>
                {canManageDrivers && driver.shift_active && <div className="fatigue-actions">
                  {driver.on_break
                    ? <button className="button-secondary compact" disabled={fatigueActionDriver === driver.driver_id} onClick={() => void handleFatigueAction(driver.driver_id, "end_break")}>{fatigueActionDriver === driver.driver_id ? "Saving…" : "End break"}</button>
                    : <button className="button-secondary compact" disabled={fatigueActionDriver === driver.driver_id} onClick={() => void handleFatigueAction(driver.driver_id, "start_break")}>{fatigueActionDriver === driver.driver_id ? "Saving…" : "Start break"}</button>}
                  {!driver.trip_active && <button className="button-secondary compact danger-button" disabled={fatigueActionDriver === driver.driver_id} onClick={() => void handleFatigueAction(driver.driver_id, "end_shift")}>End shift</button>}
                </div>}
              </div>)}
            </div>
          </div> : <div className="dashboard-data-state"><strong>No active driver shifts</strong><span>{fatigueSummary?.tracked_count ? `${fatigueSummary.tracked_count} ${fatigueSummary.tracked_count === 1 ? "driver has" : "drivers have"} a recorded shift. ` : "No trip or movement data has been reported. "}Trip starts and movement telemetry populate new shifts; record breaks while a shift is active.</span></div>}
          {fatigueActionError && <div className="insight-action-error" role="alert">{fatigueActionError}</div>}
          <div className="insight-footnote">Estimate = 18 × continuous driving hours + 3 × shift driving hours, minus logged break recovery (2 points + 0.2 per break minute, capped at 10 per break and 20 per shift). Breaks of 30 minutes reset continuous driving. Low &lt; 40, medium 40–69, high ≥ 70. This is an operational heuristic, not a legal compliance rating.</div>
        </>}
      </>}
      {kind === "fuel" && <>
        {insightsLoading && <div className="dashboard-data-state" role="status"><strong>Loading fuel and battery telemetry</strong><span>Reading current vehicle energy percentages from the backend.</span></div>}
        {!insightsLoading && (insightsError || !overviewInsights) && <div className="dashboard-data-state" role="alert"><strong>Fuel watchlist unavailable</strong><span>{insightsError || "The backend did not return fuel data."}</span></div>}
        {!insightsLoading && !insightsError && overviewInsights && <>
          <div className="fuel-threshold"><span>Vehicles at or below threshold</span><span>Low level <b>{overviewInsights.fuel_watchlist.threshold_percentage}%</b></span></div>
          {overviewInsights.fuel_watchlist.vehicles.length ? <div className="watchlist">{overviewInsights.fuel_watchlist.vehicles.map(vehicle => <div className="watch-row" key={vehicle.vehicle_id}>
            <span><strong>{vehicle.vehicle_model}</strong><small>{vehicle.registration_id || "No registration"} · {vehicle.energy_type === "battery" ? "Battery" : vehicle.fuel_type} · updated {formatTimestamp(vehicle.updated_at)}</small></span>
            <span className="watch-track"><i style={{ width: `${Math.max(0, Math.min(100, vehicle.percentage))}%` }} /><b /></span>
            <strong className="watch-low">{vehicle.percentage}%</strong>
          </div>)}</div> : <div className="dashboard-data-state"><strong>No vehicles reported below the threshold</strong><span>{unreportedFuelVehicles ? `${unreportedFuelVehicles} of ${unreportedFuelVehicles + reportedFuelVehicles} vehicles have no current percentage from telemetry.` : reportedFuelVehicles ? `All ${reportedFuelVehicles} vehicles with reported percentages are above the threshold.` : "No current vehicle energy percentages have been reported."}</span></div>}
          <div className="insight-footnote">Current percentages come from the latest vehicle telemetry. Purchase logs do not estimate remaining fuel.</div>
        </>}
      </>}
      {kind === "alerts" && <>
        {insightsLoading && <div className="dashboard-data-state" role="status"><strong>Loading active fleet alerts</strong><span>Checking current vehicle, driver and dispatch conditions.</span></div>}
        {!insightsLoading && (insightsError || !overviewInsights) && <div className="dashboard-data-state" role="alert"><strong>Fleet alerts unavailable</strong><span>{insightsError || "The backend did not return alert data."}</span></div>}
        {!insightsLoading && !insightsError && overviewInsights && (overviewInsights.alerts.length ? <div className="alert-feed">{overviewInsights.alerts.map(alert => <div className="alert-row" key={alert.id}>
          <span className={`alert-pin ${alert.severity}`} /><span className="alert-stem" />
          <div><small>{formatTimestamp(alert.created_at)}</small><strong>{alert.title}</strong><p>{alert.detail}</p></div>
          <Badge tone={alert.severity === "urgent" ? "red" : alert.severity === "warning" ? "amber" : "blue"}>{alert.severity}</Badge>
        </div>)}</div> : <div className="dashboard-data-state"><strong>No active fleet alerts</strong><span>There are no current low-level, fatigue, SOS, blocked dispatch, maintenance or stale telemetry alerts.</span></div>)}
      </>}
      <footer className="insight-modal-footer"><span>{kind === "utilisation" ? (performanceLoading ? "Loading dashboard API…" : performanceError ? "Dashboard API unavailable" : "Source: dashboard API") : (insightsLoading ? "Loading backend insights…" : insightsError ? "Backend insights unavailable" : "Source: live backend overview API")}</span>{kind === "fatigue" && <button onClick={() => { onClose(); onNavigate("Drivers"); }}>Open drivers <Icon name="arrow" size={13} /></button>}{kind === "fuel" && <button onClick={() => { onClose(); onNavigate("Vehicles"); }}>Open vehicles <Icon name="arrow" size={13} /></button>}{kind === "alerts" && <button onClick={() => { onClose(); onNavigate("Trips"); }}>Open trips <Icon name="arrow" size={13} /></button>}</footer>
    </section>
  </div>;
}
