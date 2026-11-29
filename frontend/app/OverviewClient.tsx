"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ControlCenter } from "./components/ControlCenter";
import { FleetTable } from "./components/FleetTable";
import { Icon } from "./components/Icon";
import { InsightModal } from "./components/InsightModal";
import { VehicleDetailsDrawer } from "./components/VehicleDetailsDrawer";
import { useFleet } from "./providers/FleetProvider";
import { simulationBaseUrl } from "./lib/constants";
import type { InsightKind, Vehicle } from "./lib/types";
import { endDriverBreak, endDriverShift, getOverviewInsights, retryDispatchRequest, startDriverBreak, type BackendTrip, type OverviewInsights } from "./fleetApi";

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(value: string) {
  return new Date(`${value}T00:00:00`);
}

function formatTripTime(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).formatToParts(date);
  return {
    time: `${parts.find(part => part.type === "hour")?.value ?? "—"}:${parts.find(part => part.type === "minute")?.value ?? "—"}`,
    meridiem: parts.find(part => part.type === "dayPeriod")?.value.toUpperCase() ?? "",
  };
}

function tripDateKey(trip: BackendTrip, today: string) {
  if (trip.status.toUpperCase() === "ONGOING") return today;
  const date = trip.eta_at || trip.created_at;
  if (!date) return "";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "" : localDateKey(parsed);
}

export default function OverviewPage() {
  const { authSession, vehicles, drivers, trips, backendVehicles, backendDrivers, backendTrips, dispatchRequests, setDispatchRequests, backendStatus, overviewPerformance, canManageDrivers, canManageTrips, notify, navigateTo, refreshRequests } = useFleet();
  const authAccessToken = authSession?.accessToken;
  const [insight, setInsight] = useState<InsightKind | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [overviewInsights, setOverviewInsights] = useState<OverviewInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [insightsError, setInsightsError] = useState<string | null>(null);
  const [todayDateKey, setTodayDateKey] = useState("");
  const [selectedScheduleDate, setSelectedScheduleDate] = useState("");
  const [scheduleDateMenuOpen, setScheduleDateMenuOpen] = useState(false);
  const scheduleDatePickerRef = useRef<HTMLDivElement>(null);
  const todayDateRef = useRef("");

  useEffect(() => {
    const syncToday = () => {
      const nextToday = localDateKey(new Date());
      const previousToday = todayDateRef.current;
      todayDateRef.current = nextToday;
      setTodayDateKey(nextToday);
      setSelectedScheduleDate(current => !current || current === previousToday ? nextToday : current);
    };
    syncToday();
    const interval = window.setInterval(syncToday, 60000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!scheduleDateMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !scheduleDatePickerRef.current?.contains(event.target)) setScheduleDateMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setScheduleDateMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [scheduleDateMenuOpen]);

  const refreshOverviewInsights = useCallback(async () => {
    try {
      setOverviewInsights(await getOverviewInsights());
      setInsightsError(null);
    } catch (error) {
      setOverviewInsights(null);
      setInsightsError(error instanceof Error ? error.message : "Overview insights request failed");
    } finally {
      setInsightsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authAccessToken) return;
    void refreshOverviewInsights();
    const interval = window.setInterval(() => void refreshOverviewInsights(), 10000);
    return () => window.clearInterval(interval);
  }, [authAccessToken, refreshOverviewInsights]);

  const liveDataLoaded = backendStatus === "connected";
  const activeMapRouteCount = new Set(backendTrips.filter(trip => trip.status === "DRAFT" || trip.status === "ONGOING").map(trip => trip.vehicle_id)).size;
  const dashboardVehicleCount = liveDataLoaded ? vehicles.length : 24;
  const dashboardAvailableVehicles = liveDataLoaded ? vehicles.filter(vehicle => vehicle.status === "Available").length : 18;
  const dashboardDriversOnDuty = liveDataLoaded ? drivers.filter(driver => driver.status === "Available" || driver.status === "On trip").length : 18;
  const dashboardDriversOnLeave = liveDataLoaded ? drivers.filter(driver => driver.status === "On leave").length : 4;
  const dashboardActiveTrips = liveDataLoaded ? trips.filter(trip => trip.status !== "Completed").length : 12;
  const dashboardTripsInProgress = liveDataLoaded ? trips.filter(trip => trip.status === "In progress").length : 3;
  const dashboardTripsScheduled = liveDataLoaded ? trips.filter(trip => trip.status === "Scheduled").length : 8;
  const dashboardUtilisation = overviewPerformance?.average ?? (dashboardVehicleCount ? Math.round((liveDataLoaded ? vehicles.filter(vehicle => vehicle.status === "On trip").length : 18) * 100 / dashboardVehicleCount) : 0);
  const dashboardSchedule = backendTrips
    .filter(trip => ["DRAFT", "ONGOING"].includes(trip.status.toUpperCase()))
    .map(trip => {
      const eta = trip.eta_at ? new Date(trip.eta_at) : null;
      const created = trip.created_at ? new Date(trip.created_at) : null;
      const sortTime = eta && !Number.isNaN(eta.getTime()) ? eta.getTime() : created && !Number.isNaN(created.getTime()) ? created.getTime() : 0;
      const mappedTrip = trips.find(item => item.id === trip.trip_id);
      const pointLabel = (point: BackendTrip["pickup"]) => point.label || `${point.lat.toFixed(3)}, ${point.lon.toFixed(3)}`;
      const time = formatTripTime(trip.eta_at);
      const ongoing = trip.status.toUpperCase() === "ONGOING";
      return {
        id: trip.trip_id,
        dateKey: tripDateKey(trip, todayDateKey),
        time: time?.time ?? (ongoing ? "Now" : "—"),
        meridiem: time?.meridiem ?? "",
        title: mappedTrip?.route ?? `${pointLabel(trip.pickup)} → ${pointLabel(trip.drop)}`,
        desc: `${mappedTrip?.vehicle ?? trip.vehicle_id} · ${mappedTrip?.driver ?? "Driver not assigned"}`,
        tone: ongoing ? "blue" : "teal",
        tag: ongoing ? "IN TRANSIT" : "SCHEDULED",
        sortTime,
      };
    })
    .filter(trip => trip.dateKey === selectedScheduleDate)
    .sort((left, right) => left.sortTime - right.sortTime)
    .slice(0, 4);
  const todayDate = todayDateKey ? parseDateKey(todayDateKey) : null;
  const selectedDate = selectedScheduleDate ? parseDateKey(selectedScheduleDate) : null;
  const selectedDateLabel = selectedDate
    ? new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric" }).format(selectedDate)
    : "Select date";
  const isScheduleToday = Boolean(selectedScheduleDate && selectedScheduleDate === todayDateKey);

  const insightLoadLabel = insightsLoading ? "Loading backend data…" : insightsError ? "Backend data unavailable" : null;
  const fatigueShortcut = insightLoadLabel ?? (overviewInsights?.fatigue.summary.tracked_count
    ? overviewInsights.fatigue.summary.active_count
      ? `${overviewInsights.fatigue.summary.high_count} high · ${overviewInsights.fatigue.summary.medium_count} medium · ${overviewInsights.fatigue.summary.active_count} active shifts`
      : `${overviewInsights.fatigue.summary.tracked_count} tracked · no active shifts`
    : "No driving data reported");
  const fuelShortcut = insightLoadLabel ?? (overviewInsights
    ? `${overviewInsights.fuel_watchlist.below_threshold_count} at or below ${overviewInsights.fuel_watchlist.threshold_percentage}%${overviewInsights.fuel_watchlist.unreported_vehicle_count ? ` · ${overviewInsights.fuel_watchlist.unreported_vehicle_count} unreported` : ""}`
    : "No fuel data reported");
  const alertsShortcut = insightLoadLabel ?? (overviewInsights
    ? `${overviewInsights.alert_summary.total} active · ${overviewInsights.alert_summary.urgent} urgent`
    : "No alert data reported");

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />{todayDate ? new Intl.DateTimeFormat("en-IN", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(todayDate).toUpperCase() : "LOADING DATE"}</div>
        <h1>Control center</h1>
        <p>Live work, queued assignments, blocked requests and fleet alerts.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
      </div>
    </div>

    <div className="stats-grid">
      <article className="stat-card"><div className="stat-top"><span className="stat-label">Fleet vehicles</span><span className="stat-icon navy-icon"><Icon name="truck" /></span></div><div className="stat-value">{dashboardVehicleCount} <span className="stat-change positive">{liveDataLoaded ? "Live" : "↑ 2"}</span></div><div className="stat-foot">{liveDataLoaded ? "Fleet directory" : "vs. last month"} <span className="foot-sep">·</span> <strong>{dashboardAvailableVehicles} available</strong></div></article>
      <article className="stat-card"><div className="stat-top"><span className="stat-label">Drivers on duty</span><span className="stat-icon ocean-icon"><Icon name="users" /></span></div><div className="stat-value">{dashboardDriversOnDuty} <span className="stat-change positive">{liveDataLoaded ? "Live" : "↑ 3"}</span></div><div className="stat-foot">of {liveDataLoaded ? drivers.length : 22} total drivers <span className="foot-sep">·</span> <strong>{dashboardDriversOnLeave} on leave</strong></div></article>
      <article className="stat-card"><div className="stat-top"><span className="stat-label">Active trips</span><span className="stat-icon teal-icon"><Icon name="route" /></span></div><div className="stat-value">{dashboardActiveTrips} <span className="stat-change neutral-change">{liveDataLoaded ? "Saved" : "On schedule"}</span></div><div className="stat-foot">{dashboardTripsInProgress} in progress <strong>· {dashboardTripsScheduled} scheduled</strong></div></article>
      <article className="stat-card"><div className="stat-top"><span className="stat-label">Fleet utilisation</span><span className="stat-icon charcoal-icon"><Icon name="grid" /></span></div><div className="stat-value">{dashboardUtilisation}<span className="value-unit">%</span><span className="stat-change positive">{overviewPerformance?.change_percent == null ? (liveDataLoaded ? "Live" : "↑ 4.2%") : `${overviewPerformance.change_percent >= 0 ? "↑" : "↓"} ${Math.abs(overviewPerformance.change_percent).toFixed(1)}%`}</span></div><div className="stat-foot">{overviewPerformance ? `Historical average · last ${overviewPerformance.period} days` : <>Vehicles currently <strong>on trip</strong></>}</div></article>
    </div>
    <div className="insight-shortcuts" aria-label="Fleet insights">
      <button onClick={() => setInsight("utilisation")}><span className="insight-glyph"><Icon name="route" size={16} /></span><span><strong>Utilisation trend</strong><small>76% · up 4.2% this week</small></span><Icon name="arrow" size={15} /></button>
      <button onClick={() => setInsight("fatigue")}><span className="insight-glyph"><Icon name="clock" size={16} /></span><span><strong>Driver fatigue</strong><small>{fatigueShortcut}</small></span><Icon name="arrow" size={15} /></button>
      <button onClick={() => setInsight("fuel")}><span className="insight-glyph"><Icon name="fuel" size={16} /></span><span><strong>Fuel watchlist</strong><small>{fuelShortcut}</small></span><Icon name="arrow" size={15} /></button>
      <button onClick={() => setInsight("alerts")}><span className="insight-glyph alert-glyph"><Icon name="bell" size={16} /></span><span><strong>Fleet alerts</strong><small>{alertsShortcut}</small></span><Icon name="arrow" size={15} /></button>
    </div>

    <div className="overview-grid">
      <section className="panel map-panel">
        <div className="panel-heading"><div><div className="panel-title">Live fleet activity <span className="tiny-live"><i />LIVE</span></div><p>Registered vehicle locations and saved trips</p></div><button className="subtle-button" onClick={() => navigateTo("Live map")}>Full map <Icon name="arrow" size={15} /></button></div>
        <iframe className="overview-simulation-map" src={`${simulationBaseUrl}/?mode=backend&compact=1`} title="Backend fleet map preview" referrerPolicy="strict-origin-when-cross-origin" />
        <div className="overview-map-footer"><span>{backendVehicles.length} saved vehicles</span><span>{activeMapRouteCount} active routes</span><button type="button" onClick={() => navigateTo("Live map")}>Open interactive map <Icon name="arrow" size={14} /></button></div>
      </section>
      <section className="panel schedule-panel">
        <div className="panel-heading"><div><div className="panel-title">{isScheduleToday ? "Today’s schedule" : "Trip schedule"}</div><p>{isScheduleToday ? "Upcoming arrivals and departures" : "Trips scheduled for this date"}</p></div><button className="more-button" aria-label="Schedule options" onClick={() => navigateTo("Trips")}><Icon name="more" /></button></div>
        <div className="schedule-date">
          <span className="calendar-day">{selectedDate?.getDate() ?? "—"}</span>
          <span><strong>{selectedDate ? new Intl.DateTimeFormat("en-IN", { weekday: "long" }).format(selectedDate) : "Loading date…"}</strong><small>{selectedDate ? new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(selectedDate) : ""}</small></span>
          <div className="schedule-date-picker" ref={scheduleDatePickerRef}>
            <button type="button" className="subtle-button schedule-date-trigger" aria-haspopup="dialog" aria-expanded={scheduleDateMenuOpen} onClick={() => setScheduleDateMenuOpen(open => !open)}>{isScheduleToday ? "Today" : selectedDateLabel} <Icon name="down" size={14} /></button>
            {scheduleDateMenuOpen && <div className="schedule-date-menu" role="dialog" aria-label="Choose schedule date">
              <button type="button" className="schedule-date-today" onClick={() => { if (todayDateKey) setSelectedScheduleDate(todayDateKey); setScheduleDateMenuOpen(false); }}>Go to today</button>
              <label>Choose date<input type="date" value={selectedScheduleDate} onChange={event => { setSelectedScheduleDate(event.target.value); setScheduleDateMenuOpen(false); }} /></label>
            </div>}
          </div>
        </div>
        <div className="schedule-list" aria-live="polite">
          {!selectedScheduleDate || (backendStatus === "connecting" && !backendTrips.length)
            ? <div className="schedule-empty">Loading trip schedule…</div>
            : backendStatus === "offline" || (backendStatus === "partial" && !backendTrips.length)
              ? <div className="schedule-empty">Schedule data is unavailable while the backend is disconnected.</div>
              : dashboardSchedule.length
                ? dashboardSchedule.map(item => <div className="schedule-item" key={item.id}>
                  <div className="schedule-time">{item.time}<small>{item.meridiem}</small></div>
                  <div className={`schedule-rail rail-${item.tone}`}><i /></div>
                  <div className="schedule-info"><div><strong>{item.title}</strong><span className={`schedule-tag tag-${item.tone}`}>{item.tag}</span></div><p>{item.desc}</p></div>
                </div>)
                : <div className="schedule-empty">No scheduled or in-transit trips for {selectedDate ? new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric" }).format(selectedDate) : "this date"}.</div>}
        </div>
        <button className="schedule-link" onClick={() => navigateTo("Trips")}>View trip schedule <Icon name="arrow" size={15} /></button>
      </section>
    </div>

    <ControlCenter
      requests={dispatchRequests}
      activeTrips={backendTrips.filter(trip => trip.status === "ONGOING")}
      canDispatch={canManageTrips}
      onRetry={async id => { await retryDispatchRequest(id); setDispatchRequests(await (await import("./fleetApi")).getDispatchRequests()); notify("Request queued for another assignment attempt"); }}
      onRequestAccepted={async () => { await refreshRequests(); }}
    />


    <FleetTable vehicles={vehicles.slice(0, 5)} onView={() => navigateTo("Vehicles")} onSelectVehicle={setSelectedVehicle} onRemove={() => notify("Open the Vehicles page to manage vehicles.")} canManage={false} />

    {selectedVehicle && <VehicleDetailsDrawer vehicle={selectedVehicle} trips={trips} onClose={() => setSelectedVehicle(null)} />}
    {insight && <InsightModal
      kind={insight}
      onClose={() => setInsight(null)}
      onNavigate={navigateTo}
      overviewInsights={overviewInsights}
      insightsLoading={insightsLoading}
      insightsError={insightsError}
      canManageDrivers={canManageDrivers}
      onFatigueAction={async (driverId, action) => {
        if (action === "start_break") await startDriverBreak(driverId);
        else if (action === "end_break") await endDriverBreak(driverId);
        else await endDriverShift(driverId);
        await refreshOverviewInsights();
        notify(action === "start_break" ? "Driver break started" : action === "end_break" ? "Driver break recorded" : "Driver shift ended");
      }}
    />}
  </>;
}
