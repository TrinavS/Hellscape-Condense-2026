"use client";

import { useEffect, useRef, useState } from "react";
import { getFleetPerformance, type FleetPerformance } from "../fleetApi";
import type { InsightKind, Section } from "../lib/types";
import { Badge } from "./Badge";
import { Icon } from "./Icon";

export function InsightModal({ kind, onClose, onNavigate }: { kind: InsightKind; onClose: () => void; onNavigate: (section: Section) => void }) {
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [chart, setChart] = useState<"utilisation" | "trips">("utilisation");
  const [performance, setPerformance] = useState<FleetPerformance | null>(null);
  const [performanceLoading, setPerformanceLoading] = useState(true);
  const [performanceError, setPerformanceError] = useState<string | null>(null);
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

  const title = { utilisation: "Fleet performance", fatigue: "Driver fatigue watch", fuel: "Low fuel & battery", alerts: "Recent fleet alerts" }[kind];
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

  return <div className="modal-backdrop insight-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal-card insight-modal" role="dialog" aria-modal="true" aria-labelledby="insight-title" ref={dialogRef}>
      <header className="insight-head">
        <div><span className="eyebrow"><span className="eyebrow-line" />FLEET INSIGHTS</span><h2 id="insight-title">{title}</h2><p>{kind === "utilisation" ? "Historical fleet metrics from the dashboard API." : "Demo insight preview."}</p></div>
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
      {kind === "fatigue" && <div className="insight-split"><div className="fatigue-donut"><svg viewBox="0 0 120 120" role="img" aria-label="Fatigue levels: 2 low, 1 medium, 1 high"><circle cx="60" cy="60" r="43" fill="none" stroke="#247ba0" strokeWidth="15" strokeDasharray="135 270" transform="rotate(-90 60 60)" /><circle cx="60" cy="60" r="43" fill="none" stroke="#fff" strokeWidth="15" strokeDasharray="68 270" strokeDashoffset="-135" transform="rotate(-90 60 60)" /><circle cx="60" cy="60" r="43" fill="none" stroke="#e45d5d" strokeWidth="15" strokeDasharray="67 270" strokeDashoffset="-203" transform="rotate(-90 60 60)" /></svg><strong>4</strong><small>on-trip drivers</small></div><div className="fatigue-list"><div className="insight-list-title">Needs attention</div>{[{ name: "Rohan Das", uptime: "8h 42m driving", break: "Last break · 4h ago", pct: 88, tone: "danger" }, { name: "Priya Nair", uptime: "6h 10m driving", break: "Last break · 2h ago", pct: 62, tone: "warning" }, { name: "Arjun Mehta", uptime: "3h 25m driving", break: "Last break · 55m ago", pct: 31, tone: "normal" }].map(d => <div className="fatigue-row" key={d.name}><div><strong>{d.name}</strong><span>{d.uptime} · {d.break}</span></div><div className="fatigue-track"><i className={d.tone} style={{ width: `${d.pct}%` }} /></div></div>)}</div></div>}
      {kind === "fuel" && <><div className="fuel-threshold"><span>Fuel / battery level</span><span>Refuel threshold <b>25%</b></span></div><div className="watchlist">{[{ name: "Sunrise Haul", id: "VH-2029 · Diesel", pct: 23 }, { name: "Northstar", id: "VH-2038 · Diesel", pct: 16 }, { name: "Green Mile", id: "VH-2041 · Battery", pct: 42 }, { name: "Coastal Runner", id: "VH-2046 · Diesel", pct: 91 }].map(v => <div className="watch-row" key={v.name}><span><strong>{v.name}</strong><small>{v.id}</small></span><span className="watch-track"><i style={{ width: `${v.pct}%` }} /><b /></span><strong className={v.pct < 25 ? "watch-low" : ""}>{v.pct}%</strong></div>)}</div><div className="insight-footnote">Dashed marker shows the 25% fleet alert threshold.</div></>}
      {kind === "alerts" && <div className="alert-feed">{[{ time: "10:42 AM", title: "Low fuel warning", detail: "Sunrise Haul · VH-2029 · fuel at 23%", severity: "urgent" }, { time: "10:18 AM", title: "Break recommended", detail: "Rohan Das · driving continuously for 4h 12m", severity: "warning" }, { time: "09:51 AM", title: "Vehicle back online", detail: "Bluebird Express · VH-2048 · Bengaluru route", severity: "info" }, { time: "09:16 AM", title: "Trip SOS resolved", detail: "Coastal Runner · support acknowledged", severity: "urgent" }].map((a, i) => <div className="alert-row" key={a.time}><span className={`alert-pin ${a.severity}`} /><span className="alert-stem" /><div><small>{a.time}</small><strong>{a.title}</strong><p>{a.detail}</p></div>{i === 0 && <Badge tone="red">Urgent</Badge>}</div>)}</div>}
      <footer className="insight-modal-footer"><span>{kind === "utilisation" ? (performanceLoading ? "Loading dashboard API…" : performanceError ? "Dashboard API unavailable" : "Source: dashboard API") : "Demo data shown for layout preview."}</span>{kind === "fatigue" && <button onClick={() => { onClose(); onNavigate("Drivers"); }}>Open drivers <Icon name="arrow" size={13} /></button>}{kind === "fuel" && <button onClick={() => { onClose(); onNavigate("Vehicles"); }}>Open vehicles <Icon name="arrow" size={13} /></button>}{kind === "alerts" && <button onClick={() => { onClose(); onNavigate("Trips"); }}>Open trips <Icon name="arrow" size={13} /></button>}</footer>
    </section>
  </div>;
}
