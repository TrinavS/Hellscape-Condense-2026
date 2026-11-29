"use client";

import { useCallback, useEffect, useState } from "react";
import { ControlCenter } from "./components/ControlCenter";
import { FleetTable } from "./components/FleetTable";
import { Icon } from "./components/Icon";
import { InsightModal } from "./components/InsightModal";
import { VehicleDetailsDrawer } from "./components/VehicleDetailsDrawer";
import { useFleet } from "./providers/FleetProvider";
import { simulationBaseUrl } from "./lib/constants";
import type { InsightKind, Vehicle } from "./lib/types";
import { endDriverBreak, endDriverShift, getOverviewInsights, retryDispatchRequest, startDriverBreak, type OverviewInsights } from "./fleetApi";

export default function OverviewPage() {
  const { authSession, vehicles, drivers, trips, backendVehicles, backendDrivers, backendTrips, dispatchRequests, setDispatchRequests, backendStatus, overviewPerformance, canManageDrivers, canManageTrips, notify, navigateTo, refreshRequests } = useFleet();
  const authAccessToken = authSession?.accessToken;
  const [insight, setInsight] = useState<InsightKind | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [overviewInsights, setOverviewInsights] = useState<OverviewInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [insightsError, setInsightsError] = useState<string | null>(null);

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
  const dashboardSchedule = liveDataLoaded
    ? trips.filter(trip => trip.status !== "Completed").slice(0, 4).map(trip => ({ time: "—", meridiem: "", title: trip.route, desc: `${trip.vehicle} · ${trip.driver}`, tone: trip.status === "In progress" ? "blue" : "teal", tag: trip.status.toUpperCase() }))
    : [{ time: "10:45", meridiem: "AM", title: "Mysuru → Bengaluru", desc: "Green Mile · Priya Nair", tone: "teal", tag: "ARRIVING" }, { time: "12:15", meridiem: "PM", title: "Bengaluru → Chennai", desc: "Bluebird Express · Arjun M.", tone: "blue", tag: "IN TRANSIT" }, { time: "01:30", meridiem: "PM", title: "Bengaluru → Mangaluru", desc: "Coastal Runner · Meera I.", tone: "amber", tag: "DEPARTING" }, { time: "04:10", meridiem: "PM", title: "Hyderabad → Vijayawada", desc: "Sunrise Haul · Karan Singh", tone: "blue", tag: "IN TRANSIT" }];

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
        <div className="eyebrow"><span className="eyebrow-line" />SATURDAY, NOVEMBER 28, 2026</div>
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
        <div className="panel-heading"><div><div className="panel-title">Today&apos;s schedule</div><p>Upcoming arrivals and departures</p></div><button className="more-button" aria-label="Schedule options" onClick={() => navigateTo("Trips")}><Icon name="more" /></button></div>
        <div className="schedule-date"><span className="calendar-day">28</span><span><strong>Saturday</strong><small>November 2026</small></span><button className="subtle-button">Today <Icon name="down" size={14} /></button></div>
        <div className="schedule-list">{dashboardSchedule.map((x, index) => <div className="schedule-item" key={`${x.time}-${index}`}><div className="schedule-time">{x.time}<small>{x.meridiem}</small></div><div className={`schedule-rail rail-${x.tone}`}><i /></div><div className="schedule-info"><div><strong>{x.title}</strong><span className={`schedule-tag tag-${x.tone}`}>{x.tag}</span></div><p>{x.desc}</p></div></div>)}</div>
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
