"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { downloadCsv } from "../csv";
import { addFuelLog, deleteFuelLog, getFuelLogs, type BackendFuelLog } from "../fleetApi";

const styles = Object.fromEntries([
  "page", "dark", "notice", "noticeIcon", "infoDot", "savedLabel", "metrics", "metricCard", "panel", "metricLabel", "metricValue", "metricFoot", "metricIcon", "iconBlue", "iconPale", "analysisGrid", "operationsGrid", "panelHeading", "eyebrow", "sampleTag", "fuelBreakdown", "fuelRow", "fuelRowHeading", "fuelGlyph", "fuelName", "fuelAmount", "barTrack", "fuelRowFoot", "panelFootnote", "calculatorPanel", "fuelSwitcher", "selectedFuel", "fieldLabel", "calculatorBadge", "assumptionFields", "inputWithPrefix", "calculationResult", "calculatorNote", "fillUpForm", "vehicleField", "measuredResults", "updateCheckbox", "primaryButton", "costModelPanel", "formulaBox", "modelFoot", "tripTablePanel", "tableWrap", "tripTable", "tableAmount", "fuelTag", "emptyState", "fillUpHistory", "disclaimer", "blue", "petrol", "diesel", "cng",
].map((name) => [name, `costing-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`])) as Record<string, string>;

type FuelType = "EV" | "Petrol" | "Diesel" | "CNG";
type FuelSettings = { unitPrice: number; efficiency: number };
type FuelSettingsMap = Record<FuelType, FuelSettings>;
type FleetVehicle = { id: string; name: string; model: string; plate: string; fuel: FuelType; status: string; backendManaged?: boolean };
type FleetTrip = { id: string; vehicle: string; route: string; status: string; distance: string; serviceDate: string };
type FillUp = {
  id: string;
  date: string;
  vehicleId: string;
  vehicleName: string;
  fuel: FuelType;
  distanceKm: number | null;
  quantity: number;
  amount: number;
  unitPrice: number;
  efficiency: number | null;
  odometerKm: number | null;
};
type FillUpForm = { vehicleId: string; odometerKm: string; quantity: string; amount: string };

const FUEL_TYPES: FuelType[] = ["EV", "Petrol", "Diesel", "CNG"];
const FUEL_META: Record<FuelType, { name: string; unit: string; measure: string; color: string }> = {
  EV: { name: "Electric", unit: "kWh", measure: "km / kWh", color: "blue" },
  Petrol: { name: "Petrol", unit: "L", measure: "km / L", color: "petrol" },
  Diesel: { name: "Diesel", unit: "L", measure: "km / L", color: "diesel" },
  CNG: { name: "CNG", unit: "kg", measure: "km / kg", color: "cng" },
};
const DEFAULT_SETTINGS: FuelSettingsMap = {
  EV: { unitPrice: 9, efficiency: 0.9 },
  Petrol: { unitPrice: 103, efficiency: 12 },
  Diesel: { unitPrice: 92, efficiency: 4.2 },
  CNG: { unitPrice: 88, efficiency: 14 },
};
const SETTINGS_KEY = "wayfinder-costing-settings-v1";

function numberValue(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function distanceValue(value: string) {
  const parsed = Number.parseFloat(value.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function formatMoney(value: number, decimals = 0) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: decimals,
    minimumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0);
}

function formatQuantity(value: number, unit: string) {
  return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value)} ${unit}`;
}

function loadSettings(): FuelSettingsMap {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<FuelSettingsMap> | null;
    if (!saved) return DEFAULT_SETTINGS;
    return Object.fromEntries(FUEL_TYPES.map((fuel) => {
      const value = saved[fuel];
      return [fuel, {
        unitPrice: value && Number.isFinite(value.unitPrice) && value.unitPrice > 0 ? value.unitPrice : DEFAULT_SETTINGS[fuel].unitPrice,
        efficiency: value && Number.isFinite(value.efficiency) && value.efficiency > 0 ? value.efficiency : DEFAULT_SETTINGS[fuel].efficiency,
      }];
    })) as FuelSettingsMap;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function mapFuelType(value: string): FuelType {
  return ({ EV: "EV", PETROL: "Petrol", DIESEL: "Diesel", CNG: "CNG" } as Record<string, FuelType>)[value.toUpperCase()] ?? "Diesel";
}

export default function CostingPanel({ vehicles, trips, dark, canEdit }: { vehicles: FleetVehicle[]; trips: FleetTrip[]; dark: boolean; canEdit: boolean }) {
  const [settings, setSettings] = useState<FuelSettingsMap>(DEFAULT_SETTINGS);
  const [fuelLogs, setFuelLogs] = useState<BackendFuelLog[]>([]);
  const [fuelLogsLoading, setFuelLogsLoading] = useState(true);
  const [fuelLogsError, setFuelLogsError] = useState("");
  const [fillUpError, setFillUpError] = useState("");
  const [fuelLogActionError, setFuelLogActionError] = useState("");
  const [savingFillUp, setSavingFillUp] = useState(false);
  const [deletingFuelLogId, setDeletingFuelLogId] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState("");
  const [storageReady, setStorageReady] = useState(false);
  const [selectedFuel, setSelectedFuel] = useState<FuelType>("Diesel");
  const [distanceInput, setDistanceInput] = useState("350");
  const [dateRange, setDateRange] = useState<"7d" | "30d" | "all">("30d");
  const [fuelFilter, setFuelFilter] = useState<FuelType | "all">("all");
  const [sortColumn, setSortColumn] = useState<"vehicle" | "fuel" | "distanceKm" | "costPerKm" | "spend">("spend");
  const [sortAscending, setSortAscending] = useState(false);
  const [fillUpForm, setFillUpForm] = useState<FillUpForm>({
    vehicleId: vehicles[0]?.id ?? "",
    odometerKm: "",
    quantity: "",
    amount: "",
  });
  const [applyFillUp, setApplyFillUp] = useState(true);

  useEffect(() => {
    setSettings(loadSettings());
    setStorageReady(true);
  }, []);

  useEffect(() => {
    let active = true;
    setFuelLogsLoading(true);
    setFuelLogsError("");
    void getFuelLogs(365).then(result => {
      if (active) setFuelLogs(result.records ?? []);
    }).catch(error => {
      if (active) setFuelLogsError(error instanceof Error ? error.message : "Could not load backend fuel logs.");
    }).finally(() => {
      if (active) setFuelLogsLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!fillUpForm.vehicleId && vehicles[0]?.id) setFillUpForm(previous => ({ ...previous, vehicleId: vehicles[0].id }));
  }, [vehicles, fillUpForm.vehicleId]);

  useEffect(() => {
    if (!storageReady) return;
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings, storageReady]);

  const tripEstimates = useMemo(() => trips.flatMap((trip) => {
    const vehicle = vehicles.find((item) => item.name === trip.vehicle);
    const distanceKm = distanceValue(trip.distance);
    if (!vehicle || !distanceKm) return [];
    const assumption = settings[vehicle.fuel];
    const quantity = distanceKm / assumption.efficiency;
    return [{
      id: trip.id,
      vehicle: vehicle.name,
      vehicleId: vehicle.id,
      route: trip.route,
      status: trip.status,
      serviceDate: trip.serviceDate,
      fuel: vehicle.fuel,
      distanceKm,
      quantity,
      spend: quantity * assumption.unitPrice,
      costPerKm: assumption.unitPrice / assumption.efficiency,
    }];
  }), [trips, vehicles, settings]);

  const visibleTripEstimates = useMemo(() => {
    const latestDate = tripEstimates.reduce((latest, trip) => trip.serviceDate > latest ? trip.serviceDate : latest, "");
    const fromDate = new Date(`${latestDate || "2026-11-28"}T00:00:00.000Z`);
    if (dateRange !== "all") fromDate.setUTCDate(fromDate.getUTCDate() - (dateRange === "7d" ? 6 : 29));
    const startDate = fromDate.toISOString().slice(0, 10);
    return tripEstimates.filter((trip) => (dateRange === "all" || trip.serviceDate >= startDate) && (fuelFilter === "all" || trip.fuel === fuelFilter)).sort((a, b) => {
      const left = a[sortColumn];
      const right = b[sortColumn];
      const comparison = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
      return comparison * (sortAscending ? 1 : -1);
    });
  }, [tripEstimates, dateRange, fuelFilter, sortColumn, sortAscending]);

  const totals = useMemo(() => visibleTripEstimates.reduce((sum, trip) => ({
    spend: sum.spend + trip.spend,
    distanceKm: sum.distanceKm + trip.distanceKm,
  }), { spend: 0, distanceKm: 0 }), [visibleTripEstimates]);

  const fuelSummary = useMemo(() => FUEL_TYPES.map((fuel) => {
    const rows = visibleTripEstimates.filter((trip) => trip.fuel === fuel);
    const distanceKm = rows.reduce((sum, row) => sum + row.distanceKm, 0);
    const quantity = rows.reduce((sum, row) => sum + row.quantity, 0);
    const spend = rows.reduce((sum, row) => sum + row.spend, 0);
    return { fuel, distanceKm, quantity, spend, vehicles: new Set(rows.map((row) => row.vehicleId)).size };
  }), [visibleTripEstimates]);

  const fillUps = useMemo(() => {
    const ordered = [...fuelLogs].sort((a, b) => a.filled_at.localeCompare(b.filled_at));
    const previousOdometer = new Map<string, number>();
    const mapped = ordered.map((record) => {
      const previous = previousOdometer.get(record.vehicle_id);
      const odometerKm = record.odometer_km;
      const distanceKm = odometerKm != null && previous != null && odometerKm >= previous ? odometerKm - previous : null;
      if (odometerKm != null) previousOdometer.set(record.vehicle_id, odometerKm);
      const vehicle = vehicles.find(item => item.id === record.vehicle_id);
      return {
        id: record.log_id,
        date: new Date(record.filled_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
        vehicleId: record.vehicle_id,
        vehicleName: vehicle?.name ?? record.vehicle_id,
        fuel: mapFuelType(record.fuel_type),
        distanceKm,
        quantity: record.quantity,
        amount: record.amount_paid,
        unitPrice: record.price_per_unit,
        efficiency: distanceKm != null && record.quantity > 0 ? distanceKm / record.quantity : null,
        odometerKm,
      } satisfies FillUp;
    });
    return mapped.reverse();
  }, [fuelLogs, vehicles]);

  const highestFuelSpend = [...fuelSummary].sort((a, b) => b.spend - a.spend)[0];
  const peakSpend = Math.max(...fuelSummary.map((item) => item.spend), 1);
  const activeSettings = settings[selectedFuel];
  const calculatorDistance = numberValue(distanceInput);
  const calculatorQuantity = activeSettings.efficiency > 0 ? calculatorDistance / activeSettings.efficiency : 0;
  const calculatorSpend = calculatorQuantity * activeSettings.unitPrice;
  const calculatorCostPerKm = activeSettings.efficiency > 0 ? activeSettings.unitPrice / activeSettings.efficiency : 0;

  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === fillUpForm.vehicleId) ?? vehicles[0];
  const fillUpFuel = selectedVehicle?.fuel ?? selectedFuel;
  const odometerReading = numberValue(fillUpForm.odometerKm);
  const previousOdometer = fuelLogs.filter(record => record.vehicle_id === selectedVehicle?.id && record.odometer_km != null).sort((a, b) => b.filled_at.localeCompare(a.filled_at))[0]?.odometer_km ?? null;
  const fillDistance = previousOdometer != null && odometerReading >= previousOdometer ? odometerReading - previousOdometer : 0;
  const fillQuantity = numberValue(fillUpForm.quantity);
  const fillAmount = numberValue(fillUpForm.amount);
  const measuredMileage = fillQuantity > 0 ? fillDistance / fillQuantity : 0;
  const measuredUnitPrice = fillQuantity > 0 ? fillAmount / fillQuantity : 0;
  const measuredCostPerKm = fillDistance > 0 ? fillAmount / fillDistance : 0;
  const canSaveFillUp = Boolean(canEdit && selectedVehicle?.backendManaged && odometerReading > 0 && (previousOdometer == null || odometerReading > previousOdometer) && fillQuantity && fillAmount && !savingFillUp && !fuelLogsLoading);

  function changeSort(column: typeof sortColumn) {
    if (sortColumn === column) setSortAscending((current) => !current);
    else { setSortColumn(column); setSortAscending(true); }
  }

  function exportEstimates() {
    downloadCsv("wayfinder-cost-estimates.csv", ["Trip ID", "Vehicle", "Route", "Service date", "Powertrain", "Distance km", "Estimated energy", "Cost per km INR", "Estimated cost INR"], visibleTripEstimates.map((trip) => [trip.id, trip.vehicle, trip.route, trip.serviceDate, FUEL_META[trip.fuel].name, trip.distanceKm, `${trip.quantity.toFixed(2)} ${FUEL_META[trip.fuel].unit}`, trip.costPerKm.toFixed(2), trip.spend.toFixed(2)]));
  }

  function exportFillUps() {
    downloadCsv("wayfinder-fill-up-history.csv", ["Date", "Vehicle", "Vehicle ID", "Powertrain", "Distance km", "Energy added", "Measured mileage", "Unit rate INR", "Amount paid INR"], fillUps.map((entry) => [entry.date, entry.vehicleName, entry.vehicleId, FUEL_META[entry.fuel].name, entry.distanceKm ?? "", `${entry.quantity} ${FUEL_META[entry.fuel].unit}`, entry.efficiency == null ? "" : `${entry.efficiency.toFixed(2)} ${FUEL_META[entry.fuel].measure}`, entry.unitPrice.toFixed(2), entry.amount.toFixed(2)]));
  }

  const sortButton = (label: string, column: typeof sortColumn) => <th aria-sort={sortColumn === column ? (sortAscending ? "ascending" : "descending") : "none"}><button type="button" className="costing-sort-button" aria-label={`Sort by ${label.toLowerCase()}`} onClick={() => changeSort(column)}>{label}<span aria-hidden="true">{sortColumn === column ? (sortAscending ? "↑" : "↓") : "↕"}</span></button></th>;

  function updateSetting(field: keyof FuelSettings, value: string) {
    if (!canEdit) return;
    const nextValue = numberValue(value);
    setSettings((previous) => ({
      ...previous,
      [selectedFuel]: { ...previous[selectedFuel], [field]: nextValue },
    }));
  }

  async function saveFillUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit) return;
    if (!selectedVehicle || !odometerReading || !fillQuantity || !fillAmount) return;
    if (previousOdometer != null && odometerReading <= previousOdometer) {
      setFillUpError(`Enter an odometer reading greater than the last recorded value (${previousOdometer.toLocaleString("en-IN")} km).`);
      return;
    }
    setSavingFillUp(true);
    setFillUpError("");
    setSaveMessage("");
    try {
      const result = await addFuelLog({
        vehicle_id: selectedVehicle.id,
        quantity: fillQuantity,
        amount_paid: fillAmount,
        odometer_km: odometerReading,
      });
      setFuelLogs(previous => [result.record, ...previous.filter(record => record.log_id !== result.record.log_id)]);
      if (applyFillUp) {
        setSettings(previous => ({
          ...previous,
          [selectedVehicle.fuel]: {
            unitPrice: measuredUnitPrice,
            efficiency: measuredMileage > 0 ? measuredMileage : previous[selectedVehicle.fuel].efficiency,
          },
        }));
      }
      setSaveMessage(measuredMileage > 0
        ? `${selectedVehicle.name} fill-up saved. Measured mileage is ${measuredMileage.toFixed(2)} ${FUEL_META[selectedVehicle.fuel].measure}.`
        : `${selectedVehicle.name} fill-up saved. Mileage will be calculated after the next odometer reading.`);
      setFillUpForm(previous => ({ ...previous, odometerKm: "", quantity: "", amount: "" }));
    } catch (error) {
      setFillUpError(error instanceof Error ? error.message : "Could not save the fuel log.");
    } finally {
      setSavingFillUp(false);
    }
  }

  async function removeFuelLog(entry: FillUp) {
    if (!canEdit || deletingFuelLogId) return;
    if (!window.confirm(`Delete the ${entry.date} fuel log for ${entry.vehicleName}? This cannot be undone.`)) return;
    setDeletingFuelLogId(entry.id);
    setFuelLogActionError("");
    try {
      await deleteFuelLog(entry.id);
      setFuelLogs(previous => previous.filter(record => record.log_id !== entry.id));
    } catch (error) {
      setFuelLogActionError(error instanceof Error ? error.message : "Could not delete the fuel log.");
    } finally {
      setDeletingFuelLogId(null);
    }
  }

  function updateFillField(field: keyof FillUpForm, value: string) {
    if (!canEdit) return;
    setSaveMessage("");
    setFillUpForm((previous) => ({ ...previous, [field]: value }));
  }

  return (
    <div className={`${styles.page} ${dark ? styles.dark : ""}`}>
      <div className="costing-table-controls costing-hide-print" role="group" aria-label="Costing report controls">
        <label>Trip period<select aria-label="Filter estimates by trip period" value={dateRange} onChange={(event) => setDateRange(event.target.value as typeof dateRange)}><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="all">All available</option></select></label>
        <label>Powertrain<select aria-label="Filter estimates by powertrain" value={fuelFilter} onChange={(event) => setFuelFilter(event.target.value as typeof fuelFilter)}><option value="all">All fuel types</option>{FUEL_TYPES.map((fuel) => <option key={fuel} value={fuel}>{FUEL_META[fuel].name}</option>)}</select></label>
        <button type="button" className="costing-export-button" onClick={exportEstimates}>Export estimates CSV</button>
        <button type="button" className="costing-export-button costing-print-button" onClick={() => window.print()}>Print summary</button>
      </div>
      <p className="costing-print-range">Period: {dateRange === "all" ? "All available" : dateRange === "7d" ? "Last 7 days" : "Last 30 days"} · Powertrain: {fuelFilter === "all" ? "All fuel types" : FUEL_META[fuelFilter].name}</p>
      <div className={styles.notice}>
        <span className={styles.noticeIcon}>i</span>
        <span>Spend estimates use listed trip distances and your editable fuel assumptions. Fuel logs are saved to the backend; unit price and mileage assumptions are saved in this browser.</span>
        <span className={styles.savedLabel}>{storageReady ? "Cost assumptions ready" : "Loading saved costs"}</span>
      </div>

      <section className={styles.metrics} aria-label="Fuel cost summary">
        <article className={styles.metricCard}>
          <div className={styles.metricLabel}>Estimated trip fuel spend</div>
          <div className={styles.metricValue}>{formatMoney(totals.spend)}</div>
          <div className={styles.metricFoot}>{tripEstimates.length} trips priced from current assumptions</div>
          <span className={`${styles.metricIcon} ${styles.iconBlue}`}>₹</span>
        </article>
        <article className={styles.metricCard}>
          <div className={styles.metricLabel}>Average fuel cost / km</div>
          <div className={styles.metricValue}>{formatMoney(totals.distanceKm ? totals.spend / totals.distanceKm : 0, 2)}</div>
          <div className={styles.metricFoot}>Weighted across the listed trip distance</div>
          <span className={`${styles.metricIcon} ${styles.iconPale}`}>↗</span>
        </article>
        <article className={styles.metricCard}>
          <div className={styles.metricLabel}>Distance priced</div>
          <div className={styles.metricValue}>{new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(totals.distanceKm)} <small>km</small></div>
          <div className={styles.metricFoot}>Trips with a recorded distance</div>
          <span className={`${styles.metricIcon} ${styles.iconPale}`}>↔</span>
        </article>
        <article className={styles.metricCard}>
          <div className={styles.metricLabel}>Highest fuel spend</div>
          <div className={styles.metricValue}>{highestFuelSpend?.spend ? FUEL_META[highestFuelSpend.fuel].name : "—"}</div>
          <div className={styles.metricFoot}>{highestFuelSpend?.spend ? formatMoney(highestFuelSpend.spend) : "No trips to estimate"}</div>
          <span className={`${styles.metricIcon} ${styles.iconPale}`}><FuelGlyph/></span>
        </article>
      </section>

      <div className={styles.analysisGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><span className={styles.eyebrow}>FLEET EXPENSES</span><h2>Fuel cost by powertrain</h2><p>Estimated from trip kilometres × unit rate ÷ efficiency.</p></div>
            <span className={styles.sampleTag}>{canEdit ? "Editable estimates" : "Read-only estimates"}</span>
          </div>
          <div className={styles.fuelBreakdown}>
            {fuelSummary.map(({ fuel, distanceKm, quantity, spend, vehicles: vehicleCount }) => (
              <div className={styles.fuelRow} key={fuel}>
                <div className={styles.fuelRowHeading}>
                  <span className={`${styles.fuelGlyph} ${styles[FUEL_META[fuel].color]}`}><FuelGlyph electric={fuel === "EV"}/></span>
                  <span className={styles.fuelName}><strong>{FUEL_META[fuel].name}</strong><small>{vehicleCount} {vehicleCount === 1 ? "vehicle" : "vehicles"} · {formatQuantity(quantity, FUEL_META[fuel].unit)}</small></span>
                  <span className={styles.fuelAmount}>{formatMoney(spend)}</span>
                </div>
                <div className={styles.barTrack}><span className={styles[FUEL_META[fuel].color]} style={{ width: `${Math.max(spend ? 4 : 0, spend / peakSpend * 100)}%` }}/></div>
                <div className={styles.fuelRowFoot}><span>{new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(distanceKm)} km priced</span><span>{formatMoney(settings[fuel].unitPrice / settings[fuel].efficiency, 2)} / km</span></div>
              </div>
            ))}
          </div>
          <div className={styles.panelFootnote}>Rates and mileage below are planning assumptions until replaced with your actual supplier rates or fill-up records.</div>
        </section>

        <section className={`${styles.panel} ${styles.calculatorPanel}`}>
          <div className={styles.panelHeading}>
            <div><span className={styles.eyebrow}>TRIP PLANNER</span><h2>Fuel cost calculator</h2><p>Switch fuel type and instantly recalculate the trip.</p></div>
            <span className={styles.calculatorBadge}><FuelGlyph electric={selectedFuel === "EV"}/></span>
          </div>
          <div className={styles.fuelSwitcher} role="group" aria-label="Select fuel type">
            {FUEL_TYPES.map((fuel) => <button key={fuel} type="button" aria-pressed={selectedFuel === fuel} className={selectedFuel === fuel ? styles.selectedFuel : ""} onClick={() => setSelectedFuel(fuel)}>{FUEL_META[fuel].name}</button>)}
          </div>
          <label className={styles.fieldLabel}>Trip distance <span>km</span>
            <input type="number" min="0" step="1" value={distanceInput} onChange={(event) => setDistanceInput(event.target.value)} aria-label="Trip distance in kilometres"/>
          </label>
          <div className={styles.assumptionFields}>
            <label className={styles.fieldLabel}>Price per {FUEL_META[selectedFuel].unit}
              <div className={styles.inputWithPrefix}><span>₹</span><input type="number" min="0" step="0.01" value={activeSettings.unitPrice || ""} onChange={(event) => updateSetting("unitPrice", event.target.value)} aria-label={`Price per ${FUEL_META[selectedFuel].unit}`} disabled={!canEdit}/></div>
            </label>
            <label className={styles.fieldLabel}>Efficiency <span>{FUEL_META[selectedFuel].measure}</span>
              <input type="number" min="0" step="0.01" value={activeSettings.efficiency || ""} onChange={(event) => updateSetting("efficiency", event.target.value)} aria-label={`Efficiency in ${FUEL_META[selectedFuel].measure}`} disabled={!canEdit}/>
            </label>
          </div>
          <div className={styles.calculationResult}>
            <div><span>Required {FUEL_META[selectedFuel].unit}</span><strong>{calculatorDistance && activeSettings.efficiency ? formatQuantity(calculatorQuantity, FUEL_META[selectedFuel].unit) : "—"}</strong></div>
            <div><span>Fuel cost</span><strong>{calculatorDistance && activeSettings.unitPrice && activeSettings.efficiency ? formatMoney(calculatorSpend) : "—"}</strong></div>
            <div><span>Cost per km</span><strong>{activeSettings.unitPrice && activeSettings.efficiency ? `${formatMoney(calculatorCostPerKm, 2)} / km` : "—"}</strong></div>
          </div>
          <div className={styles.calculatorNote}>{canEdit ? "Changing price or efficiency updates fleet estimates and this calculator immediately." : "Your role has read-only costing access. You can adjust the calculator distance and filters."}</div>
        </section>
      </div>

      <div className={styles.operationsGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div><span className={styles.eyebrow}>ACTUAL DATA</span><h2>Log a refuel or charge</h2><p>Enter the odometer reading, energy added and amount paid to calculate real mileage.</p></div>
          </div>
          <form className={styles.fillUpForm} onSubmit={saveFillUp}>
            <p className="costing-fill-up-hint">Enter the vehicle’s current odometer reading, energy added and receipt total. Mileage is calculated from the previous reading.</p>
            <label className={`${styles.fieldLabel} ${styles.vehicleField}`}>Vehicle
              <select value={selectedVehicle?.id ?? ""} onChange={(event) => updateFillField("vehicleId", event.target.value)} disabled={!canEdit || !vehicles.some(vehicle => vehicle.backendManaged) || fuelLogsLoading}>
                {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name} · {FUEL_META[vehicle.fuel].name}{vehicle.backendManaged ? "" : " · sample"}</option>)}
                {!vehicles.length && <option value="">No vehicles available</option>}
              </select>
            </label>
            <label className={styles.fieldLabel}>Odometer reading <span>km</span>
              <input type="number" min={previousOdometer == null ? "0.1" : String(previousOdometer + 0.1)} step="0.1" required value={fillUpForm.odometerKm} onChange={(event) => updateFillField("odometerKm", event.target.value)} placeholder={previousOdometer == null ? "e.g. 12,420" : `greater than ${previousOdometer.toLocaleString("en-IN")}`} disabled={!canEdit || !selectedVehicle?.backendManaged || fuelLogsLoading}/>
            </label>
            <label className={styles.fieldLabel}>Energy added <span>{FUEL_META[fillUpFuel].unit}</span>
              <input type="number" min="0.01" step="0.01" required value={fillUpForm.quantity} onChange={(event) => updateFillField("quantity", event.target.value)} placeholder={fillUpFuel === "EV" ? "e.g. 180" : "e.g. 42"} disabled={!canEdit || !selectedVehicle?.backendManaged}/>
            </label>
            <label className={styles.fieldLabel}>Amount paid <span>₹</span>
              <input type="number" min="0.01" step="0.01" required value={fillUpForm.amount} onChange={(event) => updateFillField("amount", event.target.value)} placeholder="e.g. 3,864" disabled={!canEdit || !selectedVehicle?.backendManaged}/>
            </label>
            <div className={styles.measuredResults}>
              <div><span>Measured mileage</span><strong>{measuredMileage ? `${measuredMileage.toFixed(2)} ${FUEL_META[fillUpFuel].measure}` : "—"}</strong></div>
              <div><span>Actual unit rate</span><strong>{measuredUnitPrice ? `${formatMoney(measuredUnitPrice, 2)} / ${FUEL_META[fillUpFuel].unit}` : "—"}</strong></div>
              <div><span>Actual cost / km</span><strong>{measuredCostPerKm ? `${formatMoney(measuredCostPerKm, 2)} / km` : "—"}</strong></div>
            </div>
            <label className={styles.updateCheckbox}><input type="checkbox" checked={applyFillUp} onChange={(event) => setApplyFillUp(event.target.checked)} disabled={!canEdit}/><span>Use this measured price and mileage in {FUEL_META[fillUpFuel].name} estimates</span></label>
            <button className={styles.primaryButton} type="submit" disabled={!canSaveFillUp}>{savingFillUp ? "Saving…" : "Save fill-up"} <span>→</span></button>
            {!selectedVehicle?.backendManaged && canEdit && <span className="costing-fill-up-hint">Fuel logs can only be added for vehicles loaded from the backend.</span>}
            {fillUpError && <span className="costing-error-message" role="alert">{fillUpError}</span>}
            {saveMessage&&<span className="costing-save-message" role="status" aria-live="polite">{saveMessage}</span>}
          </form>
        </section>

        <section className={`${styles.panel} ${styles.costModelPanel}`}>
          <div className={styles.panelHeading}>
            <div><span className={styles.eyebrow}>COST MODEL</span><h2>How the estimate works</h2><p>Each fuel type uses its own unit and mileage assumption.</p></div>
          </div>
          <div className={styles.formulaBox}>
            <span>Fuel required</span><strong>Trip km ÷ efficiency</strong><i>→</i>
            <span>Fuel expense</span><strong>Fuel required × price per unit</strong><i>→</i>
            <span>Cost per km</span><strong>Fuel expense ÷ trip km</strong>
          </div>
          <div className={styles.modelFoot}><span className={styles.infoDot}>i</span><p>EV is measured in kWh, CNG in kg, and petrol or diesel in litres. The units stay separate in the fleet summary.</p></div>
        </section>
      </div>

      <section className={`${styles.panel} ${styles.tripTablePanel}`}>
        <div className={styles.panelHeading}>
          <div><span className={styles.eyebrow}>TRIP ESTIMATES</span><h2>Fuel cost by trip</h2><p>{visibleTripEstimates.length ? `Showing ${visibleTripEstimates.length} trips calculated with current costing assumptions.` : "No trips match this period and powertrain. Adjust the filters above or add trip distances."}</p></div>
          <span className={styles.sampleTag}>{visibleTripEstimates.length} shown</span>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.tripTable}>
            <thead><tr>{sortButton("TRIP / VEHICLE","vehicle")}<th>ROUTE</th>{sortButton("POWERTRAIN","fuel")}{sortButton("DISTANCE","distanceKm")}<th>EST. ENERGY</th>{sortButton("COST / KM","costPerKm")}{sortButton("EST. FUEL COST","spend")}</tr></thead>
            <tbody>{visibleTripEstimates.map((trip) => <tr key={trip.id}>
              <td><strong>{trip.id}</strong><small>{trip.vehicle}</small></td>
              <td>{trip.route}</td>
              <td><span className={`${styles.fuelTag} ${styles[FUEL_META[trip.fuel].color]}`}>{FUEL_META[trip.fuel].name}</span></td>
              <td>{new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(trip.distanceKm)} km</td>
              <td>{formatQuantity(trip.quantity, FUEL_META[trip.fuel].unit)}</td>
              <td>{formatMoney(trip.costPerKm, 2)}</td>
              <td className={styles.tableAmount}>{formatMoney(trip.spend)}</td>
            </tr>)}</tbody>
          </table>
          {!visibleTripEstimates.length && <div className={styles.emptyState}><strong>No estimates to show</strong><span>Change the period or powertrain filter. Trips without a recorded distance are not priced.</span></div>}
        </div>
      </section>

      <section className={`${styles.panel} ${styles.fillUpHistory}`}>
        <div className={styles.panelHeading}>
          <div><span className={styles.eyebrow}>FUEL LOG</span><h2>Fill-up history</h2><p>Backend fuel logs with mileage calculated from consecutive odometer readings.</p></div>
          <div className="costing-history-actions"><span className={styles.sampleTag}>{fillUps.length} {fillUps.length === 1 ? "record" : "records"}</span>{fillUps.length>0&&<button type="button" className="costing-export-button" onClick={exportFillUps}>Export history CSV</button>}</div>
        </div>
        {fuelLogsError && <p className="costing-error-message" role="alert">{fuelLogsError}</p>}
        {fuelLogActionError && <p className="costing-error-message" role="alert">{fuelLogActionError}</p>}
        {fuelLogsLoading ? <div className={styles.emptyState}>Loading fuel logs…</div> : fuelLogsError ? <div className={styles.emptyState}>Fuel history could not be loaded.</div> : fillUps.length ? <div className={styles.tableWrap}>
          <table className={styles.tripTable}>
            <thead><tr><th>DATE / VEHICLE</th><th>POWERTRAIN</th><th>DISTANCE</th><th>ENERGY ADDED</th><th>MEASURED MILEAGE</th><th>ACTUAL UNIT RATE</th><th>AMOUNT PAID</th>{canEdit && <th>ACTIONS</th>}</tr></thead>
            <tbody>{fillUps.map((entry) => <tr key={entry.id}>
              <td><strong>{entry.date}</strong><small>{entry.vehicleName} · {entry.vehicleId}</small></td>
              <td><span className={`${styles.fuelTag} ${styles[FUEL_META[entry.fuel].color]}`}>{FUEL_META[entry.fuel].name}</span></td>
              <td>{entry.distanceKm == null ? "—" : `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(entry.distanceKm)} km`}</td>
              <td>{formatQuantity(entry.quantity, FUEL_META[entry.fuel].unit)}</td>
              <td>{entry.efficiency == null ? "—" : `${entry.efficiency.toFixed(2)} ${FUEL_META[entry.fuel].measure}`}</td>
              <td>{formatMoney(entry.unitPrice, 2)} / {FUEL_META[entry.fuel].unit}</td>
              <td className={styles.tableAmount}>{formatMoney(entry.amount)}</td>
              {canEdit && <td><button type="button" className="costing-delete-button" onClick={() => void removeFuelLog(entry)} disabled={deletingFuelLogId !== null} aria-label={`Delete ${entry.date} fuel log for ${entry.vehicleName}`}>{deletingFuelLogId === entry.id ? "Deleting…" : "Delete"}</button></td>}
            </tr>)}</tbody>
          </table>
        </div> : <div className={styles.emptyState}>No actual fill-ups logged yet. Add a refuel or charge above to build your cost history.</div>}
      </section>

      <p className={styles.disclaimer}>{canEdit ? "Fuel prices and efficiency presets are editable examples, not live supplier prices. Replace them with your actual fleet rates. Cost assumptions are saved locally; actual fuel logs are saved to the backend." : "Fuel price and efficiency settings are read-only for your role. Actual fuel logs are loaded from the backend."}</p>
    </div>
  );
}

function FuelGlyph({ electric = false }: { electric?: boolean }) {
  return electric ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 2 4.5 13h6L9.5 22 19 10h-6z"/></svg> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 22V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v17M4 12h12M8 7h4m8-1 2 2v9a2 2 0 0 1-4 0v-5h2"/></svg>;
}
