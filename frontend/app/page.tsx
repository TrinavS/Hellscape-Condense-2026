"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import CostingPanel from "./costing/CostingPanel";
import { downloadCsv } from "./csv";

type Section = "Overview" | "Live map" | "Vehicles" | "Drivers" | "Trips" | "Costing" | "RBAC";
type InsightKind = "utilisation" | "fatigue" | "fuel" | "alerts";
type Vehicle = { id: string; name: string; model: string; plate: string; status: "Available" | "On trip" | "Maintenance"; fuel: "Diesel" | "Petrol" | "CNG" | "EV"; level: number; capacity: string; driver: string; route: string };
type Driver = { id: string; name: string; initials: string; contact: string; licence: string; experience: number; status: "Available" | "On trip" | "On leave" | "Suspended"; fatigue: "Low" | "Medium" | "High" };
type Trip = { id: string; vehicle: string; route: string; driver: string; status: "In progress" | "Scheduled" | "Completed"; eta: string; distance: string; fuel: string; serviceDate: string };

const initialVehicles: Vehicle[] = [
  { id: "VH-2048", name: "Bluebird Express", model: "Tata Prima 5530.S", plate: "KA 03 MN 4821", status: "On trip", fuel: "Diesel", level: 68, capacity: "28,000 kg", driver: "Arjun Mehta", route: "Bengaluru → Chennai" },
  { id: "VH-2046", name: "Coastal Runner", model: "Ashok Leyland 1920", plate: "KA 05 PQ 7204", status: "Available", fuel: "Diesel", level: 91, capacity: "16,000 kg", driver: "—", route: "—" },
  { id: "VH-2041", name: "Green Mile", model: "Tata Ultra T.7 EV", plate: "KA 51 AC 1120", status: "On trip", fuel: "EV", level: 42, capacity: "7,500 kg", driver: "Priya Nair", route: "Mysuru → Bengaluru" },
  { id: "VH-2038", name: "Northstar", model: "Eicher Pro 6048", plate: "TN 09 JK 2486", status: "Maintenance", fuel: "Diesel", level: 16, capacity: "35,000 kg", driver: "—", route: "—" },
  { id: "VH-2035", name: "City Hopper", model: "Tata Ace Gold CNG", plate: "KA 01 AB 8316", status: "Available", fuel: "CNG", level: 74, capacity: "750 kg", driver: "—", route: "—" },
  { id: "VH-2029", name: "Sunrise Haul", model: "BharatBenz 3528C", plate: "AP 39 BR 2029", status: "On trip", fuel: "Diesel", level: 23, capacity: "32,000 kg", driver: "Karan Singh", route: "Hyderabad → Vijayawada" },
];
const initialDrivers: Driver[] = [
  { id: "DR-1024", name: "Arjun Mehta", initials: "AM", contact: "+91 98765 43210", licence: "HMV · KA-0420190012", experience: 8, status: "On trip", fatigue: "Low" },
  { id: "DR-1021", name: "Priya Nair", initials: "PN", contact: "+91 98450 12345", licence: "HMV · KA-0520210008", experience: 5, status: "On trip", fatigue: "Medium" },
  { id: "DR-1018", name: "Karan Singh", initials: "KS", contact: "+91 99887 65432", licence: "HMV · AP-0320170024", experience: 10, status: "On trip", fatigue: "Low" },
  { id: "DR-1016", name: "Meera Iyer", initials: "MI", contact: "+91 98440 72918", licence: "HMV · KA-0820220015", experience: 4, status: "Available", fatigue: "Low" },
  { id: "DR-1012", name: "Rohan Das", initials: "RD", contact: "+91 99001 16234", licence: "HMV · TN-1120180031", experience: 7, status: "Available", fatigue: "High" },
  { id: "DR-1007", name: "Divya Rao", initials: "DR", contact: "+91 98451 60789", licence: "HMV · KA-0720200028", experience: 6, status: "On leave", fatigue: "Low" },
];
const initialTrips: Trip[] = [
  { id: "TR-0832", vehicle: "Bluebird Express", route: "Bengaluru → Chennai", driver: "Arjun Mehta", status: "In progress", eta: "Today, 2:40 PM", distance: "347 km", fuel: "68%", serviceDate: "2026-11-28" },
  { id: "TR-0829", vehicle: "Green Mile", route: "Mysuru → Bengaluru", driver: "Priya Nair", status: "In progress", eta: "Today, 12:15 PM", distance: "143 km", fuel: "42%", serviceDate: "2026-11-28" },
  { id: "TR-0826", vehicle: "Sunrise Haul", route: "Hyderabad → Vijayawada", driver: "Karan Singh", status: "In progress", eta: "Today, 4:10 PM", distance: "274 km", fuel: "23%", serviceDate: "2026-11-28" },
  { id: "TR-0822", vehicle: "Coastal Runner", route: "Bengaluru → Mangaluru", driver: "Meera Iyer", status: "Scheduled", eta: "Today, 1:30 PM", distance: "351 km", fuel: "91%", serviceDate: "2026-11-28" },
  { id: "TR-0816", vehicle: "City Hopper", route: "Bengaluru city loop", driver: "Rohan Das", status: "Completed", eta: "Yesterday, 5:20 PM", distance: "62 km", fuel: "74%", serviceDate: "2026-11-27" },
];
const nav: { label: Section; icon: string; group?: string }[] = [
  { label: "Overview", icon: "grid", group: "WORKSPACE" }, { label: "Live map", icon: "map" }, { label: "Vehicles", icon: "truck" }, { label: "Drivers", icon: "users" }, { label: "Trips", icon: "route" }, { label: "Costing", icon: "calculator" }, { label: "RBAC", icon: "shield", group: "MANAGEMENT" },
];

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15m6-12v15"/></>,
    truck: <><path d="M3 6h11v12H3zM14 10h4l3 3v5h-7"/><circle cx="7.5" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    route: <><circle cx="6" cy="19" r="3"/><path d="M9 19h2a4 4 0 0 0 4-4V9a4 4 0 0 1 4-4h1"/><circle cx="18" cy="5" r="3"/></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11"/><path d="m9 12 2 2 4-4"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></>,
    moon: <path d="M20.8 14.2A8.5 8.5 0 0 1 9.8 3.2 8.5 8.5 0 1 0 20.8 14.2Z"/>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    down: <path d="m7 10 5 5 5-5"/>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    fuel: <><path d="M3 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17M3 12h12M7 7h4m8-1 2 2v9a2 2 0 0 1-4 0v-5h2"/></>,
    close: <><path d="m18 6-12 12M6 6l12 12"/></>,
    filter: <><path d="M4 7h16M7 12h10m-7 5h4"/></>,
    calculator: <><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8v4H8zM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/></>,
  };
  return <svg {...common}>{paths[name] ?? paths.grid}</svg>;
}

function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: string }) { return <span className={`badge badge-${tone}`}><i />{children}</span>; }
function Avatar({ initials, tint = "blue" }: { initials: string; tint?: string }) { return <span className={`avatar avatar-${tint}`}>{initials}</span>; }
function StatusTone(status: string) { return ({ Available: "green", "On trip": "blue", "In progress": "blue", Scheduled: "amber", Completed: "neutral", Maintenance: "amber", "On leave": "neutral", Suspended: "red", Low: "green", Medium: "amber", High: "red", OWNER: "navy", HR: "teal", TRIP_MANAGER: "blue", VIEWER: "neutral" } as Record<string, string>)[status] ?? "neutral"; }

export default function Home() {
  const [section, setSection] = useState<Section>("Overview");
  const [vehicles, setVehicles] = useState(initialVehicles);
  const [drivers, setDrivers] = useState(initialDrivers);
  const [trips, setTrips] = useState(initialTrips);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const [dark, setDark] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const [role, setRole] = useState("OWNER");
  const [modal, setModal] = useState<Section | null>(null);
  const [toast, setToast] = useState("");
  const [sort, setSort] = useState(true);
  const [insight, setInsight] = useState<InsightKind | null>(null);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [mapLayer, setMapLayer] = useState("Status");
  const canManageVehicles = role === "OWNER";
  useEffect(() => {
    const saved = window.localStorage.getItem("wayfinder-theme-v2");
    setDark(saved ? saved === "dark" : true);
    setThemeReady(true);
  }, []);
  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.classList.toggle("dark", dark);
    window.localStorage.setItem("wayfinder-theme-v2", dark ? "dark" : "light");
  }, [dark, themeReady]);
  useEffect(() => {
    if (!modal) return;
    const activeElement=document.activeElement;
    const previousFocus=activeElement instanceof HTMLElement&&!activeElement.closest(".modal-card")?activeElement:null;
    const card=document.querySelector<HTMLElement>(".modal-backdrop:not(.insight-backdrop) .modal-card");
    card?.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)')?.focus();
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();setModal(null);return;}
      if(event.key==="Tab"){
        const card=document.querySelector<HTMLElement>(".modal-backdrop:not(.insight-backdrop) .modal-card");
        const focusable=card?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])');
        if(!focusable?.length){event.preventDefault();return;}
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    document.addEventListener("keydown",onKeyDown);
    return ()=>{document.removeEventListener("keydown",onKeyDown);if(previousFocus)previousFocus.focus();else document.querySelector<HTMLElement>(".heading-actions .button-primary,.table-toolbar .button-primary")?.focus();};
  },[modal]);
  const filteredVehicles = useMemo(() => vehicles.filter(v => `${v.id} ${v.name} ${v.model} ${v.plate}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || v.status === filter)).sort((a, b) => sort ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)), [vehicles, query, filter, sort]);
  const filteredDrivers = useMemo(() => drivers.filter(d => `${d.id} ${d.name} ${d.licence}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || d.status === filter)), [drivers, query, filter]);
  const filteredTrips = useMemo(() => trips.filter(t => `${t.id} ${t.vehicle} ${t.driver} ${t.route}`.toLowerCase().includes(query.toLowerCase()) && (filter === "All statuses" || t.status === filter)), [trips, query, filter]);
  function notify(message: string) { setToast(message); window.setTimeout(() => setToast(""), 2800); }
  function addVehicle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget); const name = String(data.get("name") || "New fleet vehicle");
    setVehicles(prev => [...prev, { id: `VH-${2000 + prev.length + 1}`, name, model: String(data.get("model") || "Fleet vehicle"), plate: String(data.get("plate") || "Registration pending"), status: "Available", fuel: "Diesel", level: 100, capacity: String(data.get("capacity") || "—"), driver: "—", route: "—" }]);
    setModal(null); setQuery(""); setFilter("All statuses"); notify(`${name} added to your fleet`);
  }
  function addRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    if (modal === "Drivers") { const name = String(data.get("name") || "New driver"); const initials = name.split(/\s+/).map(part=>part[0]).join("").slice(0,2).toUpperCase(); setDrivers(prev=>[{id:`DR-${1000+prev.length+1}`,name,initials,contact:String(data.get("contact")||"—"),licence:String(data.get("licence")||"Licence pending"),experience:Number(data.get("experience")||0),status:"Available",fatigue:"Low"},...prev]); notify(`${name} added to your driver directory`); }
    if (modal === "Trips") { const vehicle=String(data.get("vehicle")||"New vehicle"); const route=String(data.get("route")||"Route pending"); setTrips(prev=>[{id:`TR-${800+prev.length+1}`,vehicle,route,driver:String(data.get("driver")||"Unassigned"),status:"Scheduled",eta:"To be confirmed",distance:"—",fuel:"100%",serviceDate:"2026-11-28"},...prev]); notify(`Trip for ${vehicle} scheduled`); }
    setModal(null); setQuery(""); setFilter("All statuses");
  }
  function removeVehicle(vehicle: Vehicle) { if (!window.confirm(`Remove ${vehicle.name} from this demo fleet? Its trip records will remain in history, but costing estimates need a matching vehicle record.`)) return; setVehicles(prev => prev.filter(v => v.id !== vehicle.id)); setSelectedVehicle(current => current?.id === vehicle.id ? null : current); notify(`${vehicle.name} removed`); }
  const navTo = (next: Section) => { setSection(next); setQuery(""); setFilter("All statuses"); };

  return <main className={`app-frame ${dark ? "theme-dark" : ""} ${section === "Costing" ? "printing-costing" : ""}`}>
    <aside className="sidebar">
      <a className="brand" href="#overview" onClick={e => {e.preventDefault(); navTo("Overview");}}><span className="brand-mark"><Icon name="route" size={21}/></span><span>wayfinder<span className="brand-period">.</span><small>FLEET INTELLIGENCE</small></span></a>
      <div className="workspace-switch"><span className="workspace-icon">N</span><span><strong>Northstar Logistics</strong><small>Operations workspace</small></span><Icon name="down" size={15}/></div>
      <nav className="primary-nav" aria-label="Main navigation">{nav.map((item, i) => <div key={item.label}>{item.group && <p className={`nav-group ${i ? "nav-group-later" : ""}`}>{item.group}</p>}<button className={`nav-link ${section === item.label ? "active" : ""}`} aria-current={section === item.label ? "page" : undefined} onClick={() => navTo(item.label)}><Icon name={item.icon}/><span>{item.label}</span>{item.label === "Live map" && <span className="live-dot"/>}{item.label === "Trips" && <span className="nav-count">3</span>}</button></div>)}</nav>
      <div className="sidebar-bottom"><div className="plan-card"><div className="plan-head"><span>Fleet health</span><span className="health-indicator"/> </div><strong>Looking good</strong><p>All systems operational</p><div className="plan-meter"><span/></div><small>3 of 24 vehicles on the road</small></div><button className="profile-button" onClick={() => notify("Account settings are coming soon")}><Avatar initials="SC" tint="teal"/><span><strong>Sam Chen</strong><small>Fleet administrator</small></span><Icon name="more"/></button></div>
    </aside>

    <section className="main-area">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{section}</strong></div><div className="top-actions"><span className="connection"><i/>All systems operational</span><button className="icon-button theme-toggle" aria-label="Toggle color theme" aria-pressed={dark} onClick={() => setDark(!dark)}><Icon name={dark ? "sun" : "moon"}/></button><button className="icon-button notification-button" aria-label="Notifications" onClick={() => notify("You’re all caught up")}><Icon name="bell"/><i/></button><span className="top-divider"/><button className="top-user" onClick={() => notify("Signed in as Sam Chen")}><Avatar initials="SC" tint="teal"/><Icon name="down" size={14}/></button></div></header>
      <div className="content">
        <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-line"/>SATURDAY, NOVEMBER 28, 2026</div><h1>{section === "Overview" ? "Good morning, Sam" : section}</h1><p>{section === "Overview" ? "Here’s what’s happening across your fleet today." : section === "Live map" ? "A live view of every vehicle moving across your network." : section === "RBAC" ? "Manage workspace access and role permissions." : section === "Costing" ? "Review fuel spend, tune vehicle assumptions and estimate trip costs." : `Manage your ${section.toLowerCase()} across the Northstar network.`}</p></div><div className="heading-actions"><div className="date-chip"><Icon name="clock" size={15}/>Last updated <strong>just now</strong></div>{(section === "Vehicles" || section === "Drivers" || section === "Trips") && (canManageVehicles || (section === "Drivers" && role === "HR") || (section === "Trips" && role === "TRIP_MANAGER")) && <button className="button-primary" onClick={() => setModal(section)}><Icon name="plus" size={17}/>Add {section === "Vehicles" ? "vehicle" : section === "Drivers" ? "driver" : "trip"}</button>}</div></div>

        {section === "Overview" && <>
          <div className="stats-grid">
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Fleet vehicles</span><span className="stat-icon navy-icon"><Icon name="truck"/></span></div><div className="stat-value">24 <span className="stat-change positive">↑ 2</span></div><div className="stat-foot">vs. last month <span className="foot-sep">·</span> <strong>18 available</strong></div><div className="mini-bars" aria-label="Fleet use by week, last 12 weeks">{[45,58,44,74,57,82,63,54,70,91,64,76].map((height,index)=><i key={index} title={`Week ${index+1}: ${height}% fleet utilisation`} style={{height:`${height}%`}}/>)}</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Drivers on duty</span><span className="stat-icon ocean-icon"><Icon name="users"/></span></div><div className="stat-value">18 <span className="stat-change positive">↑ 3</span></div><div className="stat-foot">of 22 total drivers <span className="foot-sep">·</span> <strong>4 on leave</strong></div><div className="avatar-stack"><Avatar initials="AM"/><Avatar initials="PN" tint="teal"/><Avatar initials="KS" tint="gold"/><Avatar initials="+15" tint="pale"/></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Active trips</span><span className="stat-icon teal-icon"><Icon name="route"/></span></div><div className="stat-value">12 <span className="stat-change neutral-change">On schedule</span></div><div className="stat-foot">3 arriving in the next <strong>2 hours</strong></div><div className="trip-progress"><span style={{width:"67%"}}/><span style={{width:"40%"}}/><span style={{width:"83%"}}/><span style={{width:"55%"}}/></div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Fleet utilisation</span><span className="stat-icon charcoal-icon"><Icon name="grid"/></span></div><div className="stat-value">76<span className="value-unit">%</span><span className="stat-change positive">↑ 4.2%</span></div><div className="stat-foot">Healthy range <strong>65–85%</strong></div><div className="util-track"><span/></div></article>
          </div>
          <div className="insight-shortcuts" aria-label="Fleet insights">
            <button onClick={()=>setInsight("utilisation")}><span className="insight-glyph"><Icon name="route" size={16}/></span><span><strong>Utilisation trend</strong><small>76% · up 4.2% this week</small></span><Icon name="arrow" size={15}/></button>
            <button onClick={()=>setInsight("fatigue")}><span className="insight-glyph"><Icon name="clock" size={16}/></span><span><strong>Driver fatigue</strong><small>1 driver needs a break</small></span><Icon name="arrow" size={15}/></button>
            <button onClick={()=>setInsight("fuel")}><span className="insight-glyph"><Icon name="fuel" size={16}/></span><span><strong>Fuel watchlist</strong><small>2 vehicles below 25%</small></span><Icon name="arrow" size={15}/></button>
            <button onClick={()=>setInsight("alerts")}><span className="insight-glyph alert-glyph"><Icon name="bell" size={16}/></span><span><strong>Fleet alerts</strong><small>3 recent events · 1 urgent</small></span><Icon name="arrow" size={15}/></button>
          </div>
          <div className="overview-grid"><section className="panel map-panel"><div className="panel-heading"><div><div className="panel-title">Live fleet activity <span className="tiny-live"><i/>LIVE</span></div><p>Vehicle positions across southern India</p></div><button className="subtle-button" onClick={() => navTo("Live map")}>Full map <Icon name="arrow" size={15}/></button></div><div className="map-visual"><div className="map-grid-lines"/><svg className="map-roads" viewBox="0 0 760 340" preserveAspectRatio="none" aria-label="Stylized map showing routes between Bengaluru, Chennai, Mysuru and Hyderabad"><path className="road-shadow" d="M170 226 C250 188 302 182 382 154 S506 98 617 78 M170 226 C135 178 127 134 151 75 M170 226 C266 264 347 282 461 282 M382 154 C414 119 449 91 500 49 M382 154 C359 102 352 75 369 42 M382 154 C423 196 448 240 461 282"/><path className="road-main" d="M170 226 C250 188 302 182 382 154 S506 98 617 78 M170 226 C135 178 127 134 151 75 M170 226 C266 264 347 282 461 282 M382 154 C414 119 449 91 500 49 M382 154 C359 102 352 75 369 42 M382 154 C423 196 448 240 461 282"/><path className="route-line" d="M170 226 C250 188 302 182 382 154 S506 98 617 78"/><path className="route-line secondary-route" d="M170 226 C135 178 127 134 151 75"/><path className="route-line third-route" d="M170 226 C266 264 347 282 461 282"/></svg><span className="map-city city-blr">Bengaluru<small>18 vehicles</small></span><span className="map-city city-chn">Chennai</span><span className="map-city city-mys">Mysuru</span><span className="map-city city-hyd">Hyderabad</span><span className="map-city city-vij">Vijayawada</span><span className="map-city city-hub">Mangaluru</span><button className="vehicle-pin pin-one" aria-label="Bluebird Express, on trip"><Icon name="truck" size={14}/></button><button className="vehicle-pin pin-two" aria-label="Green Mile, on trip"><Icon name="truck" size={14}/></button><button className="vehicle-pin pin-three" aria-label="Sunrise Haul, low fuel"><Icon name="truck" size={14}/><i/></button><button className="vehicle-pin pin-sos" aria-label="SOS alert vehicle"><Icon name="bell" size={13}/><i/></button><span className="map-legend"><i className="legend-teal"/>On trip <i className="legend-navy"/>Available</span><button className="map-zoom" onClick={() => navTo("Live map")}>＋<span>−</span></button><span className="map-attribution">Map data · Northstar Fleet</span></div><div className="map-footer"><span><i className="legend-teal"/>12 on the move</span><span><i className="legend-navy"/>8 available</span><span><i className="legend-amber"/>2 in maintenance</span><button onClick={() => navTo("Live map")}>View all 24 vehicles <Icon name="arrow" size={14}/></button></div></section>
            <section className="panel schedule-panel"><div className="panel-heading"><div><div className="panel-title">Today&apos;s schedule</div><p>Upcoming arrivals and departures</p></div><button className="more-button" aria-label="Schedule options" onClick={() => navTo("Trips")}><Icon name="more"/></button></div><div className="schedule-date"><span className="calendar-day">28</span><span><strong>Saturday</strong><small>November 2026</small></span><button className="subtle-button">Today <Icon name="down" size={14}/></button></div><div className="schedule-list">{[{time:"10:45",meridiem:"AM",title:"Mysuru → Bengaluru",desc:"Green Mile · Priya Nair",tone:"teal",tag:"ARRIVING"},{time:"12:15",meridiem:"PM",title:"Bengaluru → Chennai",desc:"Bluebird Express · Arjun M.",tone:"blue",tag:"IN TRANSIT"},{time:"01:30",meridiem:"PM",title:"Bengaluru → Mangaluru",desc:"Coastal Runner · Meera I.",tone:"amber",tag:"DEPARTING"},{time:"04:10",meridiem:"PM",title:"Hyderabad → Vijayawada",desc:"Sunrise Haul · Karan Singh",tone:"blue",tag:"IN TRANSIT"}].map(x=><div className="schedule-item" key={x.time}><div className="schedule-time">{x.time}<small>{x.meridiem}</small></div><div className={`schedule-rail rail-${x.tone}`}><i/></div><div className="schedule-info"><div><strong>{x.title}</strong><span className={`schedule-tag tag-${x.tone}`}>{x.tag}</span></div><p>{x.desc}</p></div></div>)}</div><button className="schedule-link" onClick={() => navTo("Trips")}>View trip schedule <Icon name="arrow" size={15}/></button></section></div>
          <FleetTable vehicles={filteredVehicles.slice(0, 5)} onView={() => navTo("Vehicles")} onSelectVehicle={setSelectedVehicle} onRemove={removeVehicle} canManage={canManageVehicles}/>
        </>}

        {section === "Live map" && <section className="panel full-map-panel"><div className="panel-heading"><div><div className="panel-title">Fleet locations <span className="tiny-live"><i/>LIVE</span></div><p>GPS positions update every 15 seconds · Demo view</p></div><div className="map-filter-chips" role="group" aria-label="Map marker layer">{["Status","Fatigue","Fuel"].map(layer=><button key={layer} className={mapLayer===layer?"chip-selected":""} aria-pressed={mapLayer===layer} onClick={()=>setMapLayer(layer)}>{layer}</button>)}</div></div><div className="map-visual big-map"><div className="map-grid-lines"/><svg className="map-roads" viewBox="0 0 1100 560" preserveAspectRatio="none"><path className="road-shadow" d="M260 365 C380 310 435 292 564 248 S750 170 910 138 M260 365 C200 275 190 200 228 115 M260 365 C420 428 540 460 680 458 M564 248 C620 180 665 122 744 68 M564 248 C520 160 515 112 540 60 M564 248 C630 325 670 390 680 458"/><path className="road-main" d="M260 365 C380 310 435 292 564 248 S750 170 910 138 M260 365 C200 275 190 200 228 115 M260 365 C420 428 540 460 680 458 M564 248 C620 180 665 122 744 68 M564 248 C520 160 515 112 540 60 M564 248 C630 325 670 390 680 458"/><path className="route-line" d="M260 365 C380 310 435 292 564 248 S750 170 910 138"/><path className="route-line secondary-route" d="M260 365 C200 275 190 200 228 115"/></svg>{[["Bengaluru","city-blr"],["Chennai","city-chn"],["Mysuru","city-mys"],["Hyderabad","city-hyd"],["Vijayawada","city-vij"],["Mangaluru","city-hub"]].map(([city,cls])=><span className={`map-city ${cls}`} key={city}>{city}</span>)}<button className={`vehicle-pin pin-one layer-${mapLayer.toLowerCase()}`}><Icon name="truck" size={14}/></button><button className={`vehicle-pin pin-two layer-${mapLayer.toLowerCase()}`}><Icon name="truck" size={14}/></button><button className={`vehicle-pin pin-three layer-${mapLayer.toLowerCase()}`}><Icon name="truck" size={14}/><i/></button><button className="vehicle-pin pin-sos" aria-label="SOS alert vehicle"><Icon name="bell" size={13}/><i/></button><span className="map-legend"><i className="legend-teal"/>On trip <i className="legend-navy"/>Available</span><button className="map-zoom">＋<span>−</span></button><span className="map-attribution">Map data · Northstar Fleet</span></div><div className="full-map-list">{vehicles.filter(v=>v.status==="On trip").map(v=><div key={v.id}><span className="vehicle-list-pin"><Icon name="truck" size={16}/></span><span><strong>{v.name}</strong><small>{v.route} · {v.driver}</small></span><span className="fuel-mini"><span style={{width:`${v.level}%`}}/></span><b>{v.level}%</b></div>)}</div></section>}

        {section === "Vehicles" && <FleetTable vehicles={filteredVehicles} onView={() => setModal("Vehicles")} onSelectVehicle={setSelectedVehicle} onRemove={removeVehicle} canManage={canManageVehicles} standalone query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} sort={() => setSort(!sort)} sortAsc={sort}/>}
        {section === "Drivers" && <DataPanel title="Driver directory" subtitle={`${filteredDrivers.length} drivers in your fleet`} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses","Available","On trip","On leave","Suspended"]} empty={filteredDrivers.length===0} onClear={()=>{setQuery("");setFilter("All statuses")}}><table><thead><tr><th>DRIVER</th><th>CONTACT</th><th>LICENCE</th><th>EXPERIENCE</th><th>FATIGUE</th><th>STATUS</th><th/></tr></thead><tbody>{filteredDrivers.map(d=><tr key={d.id}><td><div className="person-cell"><Avatar initials={d.initials}/><span><strong>{d.name}</strong><small>{d.id}</small></span></div></td><td>{d.contact}</td><td>{d.licence}</td><td>{d.experience} years</td><td><Badge tone={StatusTone(d.fatigue)}>{d.fatigue}</Badge></td><td><Badge tone={StatusTone(d.status)}>{d.status}</Badge></td><td><button className="more-button" onClick={()=>notify(`${d.name} · ${d.contact}`)} aria-label={`Actions for ${d.name}`}><Icon name="more"/></button></td></tr>)}</tbody></table></DataPanel>}
        {section === "Trips" && <TripsPanel trips={filteredTrips} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter}/>}
        {section === "Costing" && <CostingPanel vehicles={vehicles} trips={trips} dark={dark}/>}
        {section === "RBAC" && <RBACPanel role={role} setRole={setRole} notify={notify}/>}
      </div>
      <footer className="page-footer"><span>© 2026 Northstar Logistics</span><span><i/>Data shown is sample fleet information</span><a href="#help" onClick={e=>{e.preventDefault();notify("Help center is coming soon")}}>Help & feedback <Icon name="arrow" size={12}/></a></footer>
    </section>
    {modal && <div className="modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(null)}}><form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="entry-modal-title" onSubmit={modal === "Vehicles" ? addVehicle : addRecord}><div className="modal-head"><div><span className="modal-icon"><Icon name={modal === "Vehicles" ? "truck" : modal === "Drivers" ? "users" : "route"}/></span><div><h2 id="entry-modal-title">Add a {modal === "Vehicles" ? "vehicle" : modal === "Drivers" ? "driver" : "trip"}</h2><p>{modal === "Vehicles" ? "Add a vehicle to your fleet directory." : modal === "Drivers" ? "Add a driver to your fleet directory." : "Schedule a new fleet trip."}</p></div></div><button type="button" className="icon-button" onClick={()=>setModal(null)} aria-label="Close dialog"><Icon name="close"/></button></div>{modal === "Vehicles" ? <><label>Vehicle name<input name="name" placeholder="e.g. Bluebird Express" required autoFocus/></label><label>Model<input name="model" placeholder="e.g. Tata Prima 5530.S" required/></label><div className="form-row"><label>Registration number<input name="plate" placeholder="KA 01 AB 1234" required/></label><label>Max capacity<input name="capacity" placeholder="e.g. 16,000 kg"/></label></div><div className="modal-note"><Icon name="shield" size={15}/> Vehicles are initially set to Available. You can update status from the fleet table.</div></> : modal === "Drivers" ? <><label>Driver name<input name="name" placeholder="e.g. Meera Iyer" required autoFocus/></label><div className="form-row"><label>Contact number<input name="contact" placeholder="+91 98765 43210" required/></label><label>Years of experience<input name="experience" type="number" min="0" placeholder="5"/></label></div><label>Licence number &amp; type<input name="licence" placeholder="HMV · KA-0120240001" required/></label></> : <><label>Route<input name="route" placeholder="e.g. Bengaluru → Chennai" required autoFocus/></label><div className="form-row"><label>Vehicle<input name="vehicle" placeholder="Choose available vehicle" required/></label><label>Driver<input name="driver" placeholder="Choose available driver" required/></label></div><div className="modal-note"><Icon name="route" size={15}/> Choose vehicles and drivers marked Available in the fleet directory.</div></>}<div className="modal-actions"><button type="button" className="button-secondary" onClick={()=>setModal(null)}>Cancel</button><button className="button-primary" type="submit"><Icon name="plus" size={16}/>Add {modal === "Vehicles" ? "vehicle" : modal === "Drivers" ? "driver" : "trip"}</button></div></form></div>}
    {selectedVehicle && <VehicleDetailsDrawer vehicle={selectedVehicle} trips={trips} onClose={()=>setSelectedVehicle(null)}/>}
    {insight && <InsightModal kind={insight} onClose={()=>setInsight(null)} onNavigate={navTo}/>}
    {toast && <div className="toast" role="status" aria-live="polite"><span className="toast-check">✓</span>{toast}</div>}
  </main>;
}

function VehicleDetailsDrawer({vehicle,trips,onClose}:{vehicle:Vehicle;trips:Trip[];onClose:()=>void}) {
  const drawerRef=useRef<HTMLElement>(null);
  const closeRef=useRef<HTMLButtonElement>(null);
  const closeHandler=useRef(onClose);
  const [fillUps,setFillUps]=useState<{id:string;date:string;fuel:string;distanceKm:number;quantity:number;amount:number;efficiency:number}[]>([]);
  closeHandler.current=onClose;
  useEffect(()=>{
    const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    closeRef.current?.focus();
    try {
      const saved=JSON.parse(window.localStorage.getItem("wayfinder-costing-fillups-v1")??"[]") as unknown;
      if(Array.isArray(saved)) setFillUps(saved.filter((item):item is {id:string;date:string;fuel:string;distanceKm:number;quantity:number;amount:number;efficiency:number}=>Boolean(item&&typeof item==="object"&&(item as {vehicleId?:unknown}).vehicleId===vehicle.id&&typeof (item as {id?:unknown}).id==="string"&&typeof (item as {date?:unknown}).date==="string"&&typeof (item as {fuel?:unknown}).fuel==="string"&&["distanceKm","quantity","amount","efficiency"].every(key=>typeof (item as Record<string,unknown>)[key]==="number"&&Number.isFinite((item as Record<string,number>)[key])))).slice(0,5));
    } catch { setFillUps([]); }
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();closeHandler.current();return;}
      if(event.key==="Tab"){
        const focusable=drawerRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])');
        if(!focusable?.length){event.preventDefault();return;}
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    document.addEventListener("keydown",onKeyDown);
    return ()=>{document.removeEventListener("keydown",onKeyDown);previousFocus?.focus();};
  },[vehicle.id]);
  const recentTrips=[...trips].filter(trip=>trip.vehicle===vehicle.name).sort((a,b)=>b.serviceDate.localeCompare(a.serviceDate)).slice(0,4);
  const money=(amount:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(amount);
  return <div className="drawer-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section className="vehicle-drawer" role="dialog" aria-modal="true" aria-labelledby="vehicle-drawer-title" ref={drawerRef}>
    <header className="vehicle-drawer-head"><div><span className="eyebrow"><span className="eyebrow-line"/>VEHICLE DETAILS</span><h2 id="vehicle-drawer-title">{vehicle.name}</h2><p>{vehicle.id} · {vehicle.plate}</p></div><button ref={closeRef} type="button" className="icon-button" onClick={onClose} aria-label="Close vehicle details"><Icon name="close"/></button></header>
    <div className="vehicle-drawer-content">
      <section className="vehicle-detail-card"><div className="vehicle-detail-top"><span className="vehicle-cell-icon"><Icon name="truck" size={19}/></span><span><strong>{vehicle.model}</strong><small>{vehicle.capacity} max capacity</small></span><Badge tone={StatusTone(vehicle.status)}>{vehicle.status}</Badge></div><div className="vehicle-level-row"><span>{vehicle.fuel === "EV" ? "Battery" : `${vehicle.fuel} level`}</span><strong>{vehicle.level}%</strong></div><div className="vehicle-level-track"><span style={{width:`${vehicle.level}%`}}/></div><dl><div><dt>Assigned driver</dt><dd>{vehicle.driver}</dd></div><div><dt>Current route</dt><dd>{vehicle.route}</dd></div></dl></section>
      <section className="vehicle-drawer-section"><div className="vehicle-section-heading"><h3>Recent trips</h3><span>{recentTrips.length}</span></div>{recentTrips.length?<div className="vehicle-history-list">{recentTrips.map(trip=><article key={trip.id}><span className="vehicle-history-icon"><Icon name="route" size={15}/></span><div><strong>{trip.route}</strong><small>{trip.id} · {trip.eta}</small></div><Badge tone={StatusTone(trip.status)}>{trip.status}</Badge></article>)}</div>:<div className="drawer-empty-state"><strong>No trips for this vehicle</strong><p>Assigned trips will show here.</p></div>}</section>
      <section className="vehicle-drawer-section"><div className="vehicle-section-heading"><h3>Fuel and charge history</h3><span>{fillUps.length}</span></div>{fillUps.length?<div className="vehicle-history-list">{fillUps.map(entry=><article key={entry.id}><span className="vehicle-history-icon"><Icon name="fuel" size={15}/></span><div><strong>{entry.date} · {money(entry.amount)}</strong><small>{entry.distanceKm.toLocaleString("en-IN")} km · {entry.quantity} {entry.fuel==="EV"?"kWh":entry.fuel==="CNG"?"kg":"L"} · {entry.efficiency.toFixed(2)} km per unit</small></div></article>)}</div>:<div className="drawer-empty-state"><strong>No fill-ups recorded</strong><p>Log a refuel or charge in Costing to build this history.</p></div>}</section>
    </div>
    <footer className="vehicle-drawer-footer"><span>Vehicle data shown from this demo workspace.</span><button className="button-secondary" type="button" onClick={onClose}>Done</button></footer>
  </section></div>;
}

function InsightModal({kind,onClose,onNavigate}:{kind:InsightKind;onClose:()=>void;onNavigate:(section:Section)=>void}) {
  const [range,setRange]=useState<"7d"|"30d">("7d");
  const [chart,setChart]=useState<"utilisation"|"trips">("utilisation");
  const dialogRef=useRef<HTMLElement>(null);
  const closeRef=useRef<HTMLButtonElement>(null);
  const closeHandler=useRef(onClose);
  closeHandler.current=onClose;
  useEffect(()=>{
    const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    closeRef.current?.focus();
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();closeHandler.current();return;}
      if(event.key==="Tab"){
        const focusable=dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex]:not([tabindex="-1"])');
        if(!focusable?.length){event.preventDefault();return;}
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
    };
    document.addEventListener("keydown",onKeyDown);
    return ()=>{document.removeEventListener("keydown",onKeyDown);previousFocus?.focus();};
  },[]);
  const title={utilisation:"Fleet performance",fatigue:"Driver fatigue watch",fuel:"Low fuel & battery",alerts:"Recent fleet alerts"}[kind];
  const usage=range==="7d"?[68,72,70,78,74,81,76]:[59,63,66,64,72,69,74,68,77,73,70,79,76,82,75,71,78,80,73,76,84,79,74,82,77,72,80,85,78,76];
  const days=range==="7d"?["M","T","W","T","F","S","S"]:["1","5","10","15","20","25","30"];
  const polyline=usage.map((value,index)=>`${18+index*(264/(usage.length-1))},${150-value*1.2}`).join(" ");
  const tripBars=[5,7,6,9,8,11,10];
  return <div className="modal-backdrop insight-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><section className="modal-card insight-modal" role="dialog" aria-modal="true" aria-labelledby="insight-title" ref={dialogRef}><header className="insight-head"><div><span className="eyebrow"><span className="eyebrow-line"/>FLEET INSIGHTS</span><h2 id="insight-title">{title}</h2><p>Sample overview metrics · connect historical and live APIs for production data.</p></div><button ref={closeRef} className="icon-button" aria-label="Close insights" onClick={onClose}><Icon name="close"/></button></header>
    {kind==="utilisation"&&<><div className="insight-controls"><div className="insight-tabs"><button className={chart==="utilisation"?"chosen":""} aria-pressed={chart==="utilisation"} onClick={()=>setChart("utilisation")}>Utilisation</button><button className={chart==="trips"?"chosen":""} aria-pressed={chart==="trips"} onClick={()=>setChart("trips")}>Trips per day</button></div><div className="insight-tabs range-tabs"><button className={range==="7d"?"chosen":""} aria-pressed={range==="7d"} onClick={()=>setRange("7d")}>7 days</button><button className={range==="30d"?"chosen":""} aria-pressed={range==="30d"} onClick={()=>setRange("30d")}>30 days</button></div></div><div className="chart-summary"><strong>{chart==="utilisation"?"76%":"8.0"}</strong><span>{chart==="utilisation"?"average fleet utilisation":"average trips per day"}</span><Badge tone="blue">↑ 4.2% vs prior period</Badge></div><div className="trend-chart">{chart==="utilisation"?<svg viewBox="0 0 300 170" role="img" aria-label="Fleet utilisation trend with a 65 to 85 percent healthy band"><rect x="18" y="48" width="264" height="24" rx="4" fill="rgba(36,123,160,.20)"/><line x1="18" y1="48" x2="282" y2="48" stroke="#247ba0" strokeDasharray="4 4"/><line x1="18" y1="72" x2="282" y2="72" stroke="#247ba0" strokeDasharray="4 4"/><polyline points={polyline} fill="none" stroke="#247ba0" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>{usage.map((v,i)=><circle key={i} cx={18+i*(264/(usage.length-1))} cy={150-v*1.2} r="2.5" fill="#fff" stroke="#247ba0" strokeWidth="2"/>)}<text x="20" y="42">85%</text><text x="20" y="85">65%</text></svg>:<svg viewBox="0 0 300 170" role="img" aria-label="Trips completed each day"><line x1="20" y1="142" x2="282" y2="142" stroke="#fff" strokeOpacity=".35"/>{tripBars.map((n,i)=><g key={i}><rect x={32+i*36} y={142-n*10} width="18" height={n*10} rx="3" fill="#247ba0"/><rect x={32+i*36} y={142-n*10} width="18" height={Math.max(10,n*2)} rx="3" fill="#fff"/><text x={38+i*36} y="158">{days[i]}</text></g>)}</svg>}</div><div className="chart-legend"><span><i/> {chart==="utilisation"?"Utilisation":"On time"}</span>{chart==="utilisation"&&<span><i className="band-key"/> Healthy range 65–85%</span>}<button onClick={()=>{onClose();onNavigate("Vehicles")}}>View vehicles <Icon name="arrow" size={13}/></button></div></>}
    {kind==="fatigue"&&<div className="insight-split"><div className="fatigue-donut"><svg viewBox="0 0 120 120" role="img" aria-label="Fatigue levels: 2 low, 1 medium, 1 high"><circle cx="60" cy="60" r="43" fill="none" stroke="#247ba0" strokeWidth="15" strokeDasharray="135 270" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="43" fill="none" stroke="#fff" strokeWidth="15" strokeDasharray="68 270" strokeDashoffset="-135" transform="rotate(-90 60 60)"/><circle cx="60" cy="60" r="43" fill="none" stroke="#e45d5d" strokeWidth="15" strokeDasharray="67 270" strokeDashoffset="-203" transform="rotate(-90 60 60)"/></svg><strong>4</strong><small>on-trip drivers</small></div><div className="fatigue-list"><div className="insight-list-title">Needs attention</div>{[{name:"Rohan Das",uptime:"8h 42m driving",break:"Last break · 4h ago",pct:88,tone:"danger"},{name:"Priya Nair",uptime:"6h 10m driving",break:"Last break · 2h ago",pct:62,tone:"warning"},{name:"Arjun Mehta",uptime:"3h 25m driving",break:"Last break · 55m ago",pct:31,tone:"normal"}].map(d=><div className="fatigue-row" key={d.name}><div><strong>{d.name}</strong><span>{d.uptime} · {d.break}</span></div><div className="fatigue-track"><i className={d.tone} style={{width:`${d.pct}%`}}/></div></div>)}</div></div>}
    {kind==="fuel"&&<><div className="fuel-threshold"><span>Fuel / battery level</span><span>Refuel threshold <b>25%</b></span></div><div className="watchlist">{[{name:"Sunrise Haul",id:"VH-2029 · Diesel",pct:23},{name:"Northstar",id:"VH-2038 · Diesel",pct:16},{name:"Green Mile",id:"VH-2041 · Battery",pct:42},{name:"Coastal Runner",id:"VH-2046 · Diesel",pct:91}].map(v=><div className="watch-row" key={v.name}><span><strong>{v.name}</strong><small>{v.id}</small></span><span className="watch-track"><i style={{width:`${v.pct}%`}}/><b/></span><strong className={v.pct<25?"watch-low":""}>{v.pct}%</strong></div>)}</div><div className="insight-footnote">Dashed marker shows the 25% fleet alert threshold.</div></>}
    {kind==="alerts"&&<div className="alert-feed">{[{time:"10:42 AM",title:"Low fuel warning",detail:"Sunrise Haul · VH-2029 · fuel at 23%",severity:"urgent"},{time:"10:18 AM",title:"Break recommended",detail:"Rohan Das · driving continuously for 4h 12m",severity:"warning"},{time:"09:51 AM",title:"Vehicle back online",detail:"Bluebird Express · VH-2048 · Bengaluru route",severity:"info"},{time:"09:16 AM",title:"Trip SOS resolved",detail:"Coastal Runner · support acknowledged",severity:"urgent"}].map((a,i)=><div className="alert-row" key={a.time}><span className={`alert-pin ${a.severity}`}/><span className="alert-stem" /><div><small>{a.time}</small><strong>{a.title}</strong><p>{a.detail}</p></div>{i===0&&<Badge tone="red">Urgent</Badge>}</div>)}</div>}
    <footer className="insight-modal-footer"><span>Demo data shown for layout preview.</span>{kind==="fatigue"&&<button onClick={()=>{onClose();onNavigate("Drivers")}}>Open drivers <Icon name="arrow" size={13}/></button>}{kind==="fuel"&&<button onClick={()=>{onClose();onNavigate("Vehicles")}}>Open vehicles <Icon name="arrow" size={13}/></button>}{kind==="alerts"&&<button onClick={()=>{onClose();onNavigate("Trips")}}>Open trips <Icon name="arrow" size={13}/></button>}</footer>
  </section></div>;
}

function TableToolbar({ query, setQuery, filter, setFilter, filters, action }: { query: string; setQuery: (s:string)=>void; filter: string; setFilter: (s:string)=>void; filters: string[]; action?: ReactNode }) { return <div className="table-toolbar"><label className="search-box"><Icon name="search" size={16}/><input aria-label="Search table rows by name, ID or route" placeholder="Search by name, ID or route..." value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="select-wrap"><Icon name="filter" size={15}/><select aria-label="Filter table by status" value={filter} onChange={e=>setFilter(e.target.value)}>{filters.map(f=><option key={f}>{f}</option>)}</select><Icon name="down" size={14}/></label>{action}</div>; }

function FleetTable({ vehicles, onView, onSelectVehicle, onRemove, canManage, standalone=false, query="", setQuery=()=>{}, filter="All statuses", setFilter=()=>{}, sort=()=>{}, sortAsc=true }: { vehicles: Vehicle[]; onView: ()=>void; onSelectVehicle:(v:Vehicle)=>void; onRemove:(v:Vehicle)=>void; canManage:boolean; standalone?:boolean; query?:string; setQuery?:(s:string)=>void; filter?:string; setFilter?:(s:string)=>void; sort?:()=>void; sortAsc?:boolean }) {
  const exportVehicles = () => downloadCsv("wayfinder-vehicles.csv", ["Vehicle ID", "Name", "Model", "Registration", "Status", "Powertrain", "Fuel or battery level", "Capacity", "Driver", "Route"], vehicles.map(v => [v.id, v.name, v.model, v.plate, v.status, v.fuel, `${v.level}%`, v.capacity, v.driver, v.route]));
  const toolbarActions = <div className="table-actions">{standalone&&<button className="button-secondary compact" onClick={exportVehicles}>Export CSV</button>}{standalone&&canManage&&<button className="button-primary compact" onClick={onView}><Icon name="plus" size={16}/>Add vehicle</button>}</div>;
  return <section className={`panel fleet-panel ${standalone ? "standalone-table" : ""}`}><div className="panel-heading"><div><div className="panel-title">{standalone ? "Vehicle directory" : "Fleet overview"}</div><p>{standalone ? `${vehicles.length} vehicles shown · demo fleet data` : "A snapshot of your active vehicles"}</p></div>{!standalone && <button className="subtle-button" onClick={onView}>All vehicles <Icon name="arrow" size={15}/></button>}</div>{standalone&&<TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses","Available","On trip","Maintenance"]} action={toolbarActions}/>}<div className="table-scroll"><table><thead><tr><th>VEHICLE / MODEL</th><th>REGISTRATION</th><th aria-sort={sortAsc ? "ascending" : "descending"}><button className="sort-button" aria-label={`Sort vehicles by name ${sortAsc ? "descending" : "ascending"}`} onClick={sort}>VEHICLE NAME <span aria-hidden="true">{sortAsc?"↑":"↓"}</span></button></th><th>STATUS</th><th>FUEL</th><th>CAPACITY</th><th>DETAILS</th></tr></thead><tbody>{vehicles.map(v=><tr key={v.id}><td><div className="vehicle-cell"><span className={`vehicle-cell-icon ${v.fuel === "EV" ? "ev-icon" : ""}`}><Icon name="truck" size={17}/></span><span><strong>{v.model}</strong><small>{v.id}</small></span></div></td><td className="registration">{v.plate}</td><td><button className="details-link" onClick={()=>onSelectVehicle(v)} aria-label={`View details for ${v.name}`}>{v.name}</button></td><td><Badge tone={StatusTone(v.status)}>{v.status}</Badge></td><td><div className="fuel-cell"><span className={`fuel-track ${v.level < 25 ? "fuel-low" : ""}`}><i style={{width:`${v.level}%`}}/></span><span>{v.fuel === "EV" ? "Battery" : v.fuel} · {v.level}%</span></div></td><td>{v.capacity}</td><td><div className="row-actions"><button className="more-button" aria-label={`View details for ${v.name}`} onClick={()=>onSelectVehicle(v)}><Icon name="more"/></button>{canManage&&<button className="more-button remove-row-button" aria-label={`Remove ${v.name}`} onClick={()=>onRemove(v)}>Remove</button>}</div></td></tr>)}</tbody></table>{vehicles.length===0&&<div className="empty-state"><span><Icon name="search"/></span><strong>No vehicles match these filters</strong><p>Change the search phrase or choose a different status.</p><button className="button-secondary" onClick={()=>{setQuery("");setFilter("All statuses")}}>Clear search and filters</button></div>}</div><div className="table-pagination"><span>Showing <strong>{vehicles.length}</strong> vehicles</span><div><button disabled aria-label="Previous page">← Previous</button><button disabled aria-label="Next page">Next →</button></div></div></section>;
}

function DataPanel({ title, subtitle, query, setQuery, filter, setFilter, filters, children, empty=false, onClear }: {title:string;subtitle:string;query:string;setQuery:(s:string)=>void;filter:string;setFilter:(s:string)=>void;filters:string[];children:ReactNode;empty?:boolean;onClear?:()=>void}) { return <section className="panel data-panel"><div className="panel-heading"><div><div className="panel-title">{title}</div><p>{subtitle}</p></div></div><TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={filters}/><div className="table-scroll">{empty?<div className="empty-state"><strong>No drivers match these filters</strong><p>Try a different name or status.</p><button className="button-secondary" onClick={onClear}>Clear search and filters</button></div>:children}</div><div className="table-pagination"><span>{subtitle}</span><div><button disabled aria-label="Previous page">← Previous</button><button disabled aria-label="Next page">Next →</button></div></div></section>; }

function TripsPanel({trips,query,setQuery,filter,setFilter}:{trips:Trip[];query:string;setQuery:(s:string)=>void;filter:string;setFilter:(s:string)=>void}) {
  const [tab,setTab]=useState("Current");
  const [sortKey,setSortKey]=useState<"vehicle"|"route"|"driver"|"status"|"eta"|"distance">("eta");
  const [sortAsc,setSortAsc]=useState(true);
  const rows=trips.filter(t=>tab==="Current"?t.status!=="Completed":t.status==="Completed").sort((a,b)=>{
    const sortableValue=(trip:Trip)=>{
      if(sortKey==="distance") return Number.parseFloat(trip.distance.replace(/,/g,""))||0;
      if(sortKey==="eta"){
        const match=trip.eta.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        if(!match) return Number.MAX_SAFE_INTEGER;
        const hour=Number(match[1])%12+(match[3].toUpperCase()==="PM"?12:0);
        return hour*60+Number(match[2]);
      }
      return trip[sortKey].toLowerCase();
    };
    const left=sortableValue(a);
    const right=sortableValue(b);
    return (typeof left==="number"&&typeof right==="number"?left-right:String(left).localeCompare(String(right)))*(sortAsc?1:-1);
  });
  const changeSort=(key:typeof sortKey)=>{if(sortKey===key)setSortAsc(value=>!value);else{setSortKey(key);setSortAsc(true);}};
  const exportTrips=()=>downloadCsv("wayfinder-trips.csv",["Trip ID","Vehicle","Route","Driver","Status","ETA","Distance","Fuel or battery level","Date"],rows.map(t=>[t.id,t.vehicle,t.route,t.driver,t.status,t.eta,t.distance,t.fuel,t.serviceDate]));
  const sortableHeader=(label:string,key:typeof sortKey)=><th aria-sort={sortKey===key?(sortAsc?"ascending":"descending"):"none"}><button className="sort-button" onClick={()=>changeSort(key)}>{label}<span aria-hidden="true">{sortKey===key?(sortAsc?"↑":"↓"):"↕"}</span></button></th>;
  return <section className="panel data-panel"><div className="panel-heading"><div><div className="panel-title">Trip management</div><p>Track active journeys and browse completed deliveries.</p></div><div className="trip-kpis"><span><i/>3 in progress</span><span><i/>8 scheduled</span></div></div><div className="trip-tabs" role="tablist" aria-label="Trip view"><button role="tab" aria-selected={tab==="Current"} className={tab==="Current"?"selected":""} onClick={()=>setTab("Current")}>Current <span>11</span></button><button role="tab" aria-selected={tab==="History"} className={tab==="History"?"selected":""} onClick={()=>setTab("History")}>History <span>248</span></button></div><TableToolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} filters={["All statuses","In progress","Scheduled","Completed"]} action={<button className="button-secondary compact" onClick={exportTrips}>Export CSV</button>}/><div className="table-scroll"><table><thead><tr><th>TRIP ID</th>{sortableHeader("VEHICLE","vehicle")}{sortableHeader("ROUTE","route")}{sortableHeader("DRIVER","driver")}{sortableHeader("STATUS","status")}{sortableHeader("ETA","eta")}{sortableHeader("DISTANCE","distance")}<th>FUEL</th></tr></thead><tbody>{rows.map(t=><tr key={t.id}><td><strong>{t.id}</strong></td><td>{t.vehicle}</td><td><span className="route-text">{t.route}</span></td><td>{t.driver}</td><td><Badge tone={StatusTone(t.status)}>{t.status}</Badge></td><td>{t.eta}</td><td>{t.distance}</td><td><div className="fuel-cell"><span className={`fuel-track ${parseInt(t.fuel)<25?"fuel-low":""}`}><i style={{width:t.fuel}}/></span>{t.fuel}</div></td></tr>)}</tbody></table>{!rows.length&&<div className="empty-state"><strong>{trips.length?"No trips match these filters":"No trip records yet"}</strong><p>{trips.length?"Try changing the search, status or trip tab.":"Add a trip to start tracking a scheduled delivery."}</p>{trips.length>0&&<button className="button-secondary" onClick={()=>{setQuery("");setFilter("All statuses");setTab("Current")}}>Clear search and filters</button>}</div>}</div><div className="table-pagination"><span>Showing <strong>{rows.length}</strong> trips</span><div><button disabled aria-label="Previous page">← Previous</button><button disabled aria-label="Next page">Next →</button></div></div></section>;
}

function RBACPanel({role,setRole,notify}:{role:string;setRole:(r:string)=>void;notify:(s:string)=>void}) { const people=[{n:"Sam Chen",e:"sam.chen@northstar.io",i:"SC",r:"OWNER"},{n:"Arjun Mehta",e:"arjun.mehta@northstar.io",i:"AM",r:"TRIP_MANAGER"},{n:"Priya Nair",e:"priya.nair@northstar.io",i:"PN",r:"HR"},{n:"Rohan Das",e:"rohan.das@northstar.io",i:"RD",r:"VIEWER"}];return <div className="rbac-layout"><section className="panel data-panel users-panel"><div className="panel-heading"><div><div className="panel-title">Workspace members</div><p>Manage who can access your fleet workspace.</p></div><button className="button-primary compact" onClick={()=>notify("Invite flow will be available when user management API is connected")}><Icon name="plus" size={16}/>Invite member</button></div><div className="member-list">{people.map(p=><div className="member-row" key={p.e}><Avatar initials={p.i}/><span><strong>{p.n}</strong><small>{p.e}</small></span><Badge tone={StatusTone(p.r)}>{p.r.replace("_"," ")}</Badge><select aria-label={`Role for ${p.n}`} value={p.n==="Sam Chen"?role:p.r} disabled={p.n==="Sam Chen"} onChange={()=>notify(`Role changes for ${p.n} need the users API`)}><option>OWNER</option><option>TRIP_MANAGER</option><option>HR</option><option>VIEWER</option></select><button className="more-button" onClick={()=>notify(`${p.n} · ${p.e}`)}><Icon name="more"/></button></div>)}</div><div className="rbac-note"><Icon name="shield" size={16}/><span>Role changes are shown as a UI preview. Connect a user management API to save changes.</span></div></section><section className="panel role-panel"><div className="panel-heading"><div><div className="panel-title">Your access preview</div><p>Switch roles to preview permissions.</p></div></div><label className="role-select-label">ACTIVE ROLE<select value={role} onChange={e=>setRole(e.target.value)}><option>OWNER</option><option>TRIP_MANAGER</option><option>HR</option><option>VIEWER</option></select></label><div className="permission-list">{[["View dashboard & map",true],["View vehicles, trips & drivers",true],["Manage vehicle records",role==="OWNER"],["Manage trips",role==="OWNER"||role==="TRIP_MANAGER"],["Manage driver records",role==="OWNER"||role==="HR"],["Manage users & roles",role==="OWNER"]].map(([label,yes])=><div key={String(label)}><span>{label}</span><b className={yes?"permission-yes":"permission-no"}>{yes?"✓":"—"}</b></div>)}</div><p className="rbac-footnote">Permissions control which actions appear in the interface. Your backend should enforce access on every request.</p></section></div>; }
