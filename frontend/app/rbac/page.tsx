"use client";

import { Icon } from "../components/Icon";
import { RBACPanel } from "../components/RBACPanel";
import { useFleet } from "../providers/FleetProvider";

export default function RBACPage() {
  const { authSession, notify } = useFleet();
  if (!authSession) return null;

  return <>
    <div className="page-heading">
      <div>
        <div className="eyebrow"><span className="eyebrow-line" />MANAGEMENT</div>
        <h1>RBAC</h1>
        <p>Manage workspace access and role permissions.</p>
      </div>
      <div className="heading-actions">
        <div className="date-chip"><Icon name="clock" size={15} />Last updated <strong>just now</strong></div>
      </div>
    </div>
    <RBACPanel user={authSession.user} notify={notify} />
  </>;
}
