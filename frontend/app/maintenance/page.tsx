"use client";

import { MaintenancePanel } from "../components/MaintenancePanel";
import { Icon } from "../components/Icon";
import { useFleet } from "../providers/FleetProvider";

export default function MaintenancePage() {
  const { backendVehicles, role, notify } = useFleet();
  const canManage = role === "ADMIN" || role === "MANAGER" || role === "HR";

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />OPERATIONS</div>
        <h1>Maintenance</h1>
        <p>Manage your maintenance across the Northstar network.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
      </div>
    </div>
    <MaintenancePanel vehicles={backendVehicles} canManage={canManage} notify={notify} />
  </>;
}
