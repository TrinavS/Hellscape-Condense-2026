"use client";

import CostingPanel from "./CostingPanel";
import { Icon } from "../components/Icon";
import { useFleet } from "../providers/FleetProvider";

export default function CostingPage() {
  const { vehicles, trips, dark, canEditCosting } = useFleet();

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />FINANCE</div>
        <h1>Costing</h1>
        <p>Review fuel spend, tune vehicle assumptions and estimate trip costs.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
      </div>
    </div>
    <CostingPanel vehicles={vehicles} trips={trips} dark={dark} canEdit={canEditCosting} />
  </>;
}
