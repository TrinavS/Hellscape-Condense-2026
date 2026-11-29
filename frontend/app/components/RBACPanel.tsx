"use client";

import { useState, type FormEvent } from "react";
import { createStaffAccount, type AuthUser, type UserRole } from "../fleetApi";
import { roleDescriptions } from "../lib/constants";
import { statusTone } from "../lib/utils";
import { Avatar } from "./Avatar";
import { Badge } from "./Badge";
import { Icon } from "./Icon";

export function RBACPanel({ user, notify }: { user: AuthUser; notify: (message: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function submitStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setCreating(true);
    setError("");
    setFeedback("");
    try {
      const result = await createStaffAccount({
        username: String(data.get("username") ?? "").trim(),
        email: String(data.get("email") ?? "").trim(),
        password: String(data.get("password") ?? ""),
        role: String(data.get("role") ?? "HR") as Exclude<UserRole, "ADMIN">,
      });
      setFeedback(`${result.user.username} was created as ${result.user.role}.`);
      form.reset();
      notify("Staff account created.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the staff account.");
    } finally {
      setCreating(false);
    }
  }

  const permissionRows: [string, UserRole[]][] = [
    ["Read dashboard, vehicles, drivers and trips", ["ADMIN", "MANAGER", "ACCOUNTANT", "HR"]],
    ["Manage vehicle records", ["ADMIN", "MANAGER", "HR"]],
    ["Manage driver records", ["ADMIN", "MANAGER", "HR"]],
    ["Assign trips through the fleet engine", ["ADMIN", "MANAGER", "HR"]],
    ["Manage costing records", ["ADMIN", "MANAGER", "ACCOUNTANT"]],
    ["Create staff accounts", ["ADMIN"]],
  ];

  return <div className="rbac-layout">
    <section className="panel data-panel users-panel">
      <div className="panel-heading"><div><div className="panel-title">Signed-in account</div><p>Identity and role returned by the backend at login.</p></div></div>
      <div className="current-user-row"><Avatar initials={user.username.split(/[\s._-]+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "U"} /><div><strong>{user.username}</strong><small>{user.email}</small></div><Badge tone={statusTone(user.role)}>{user.role}</Badge></div>
      <div className="rbac-note"><Icon name="shield" size={16} /><span>{roleDescriptions[user.role]} The same JWT bearer token is sent with protected API requests.</span></div>
      <p className="rbac-footnote">The current backend provides staff creation, but no staff-list or existing-role update endpoint. This panel therefore shows the signed-in account and does not invent editable member records.</p>
    </section>
    <section className="panel role-panel">
      <div className="panel-heading"><div><div className="panel-title">Create staff account</div><p>Admin-only form using the existing backend endpoint.</p></div></div>
      <form className="staff-create-form" onSubmit={submitStaff}>
        <label>Username<input name="username" minLength={1} maxLength={50} required autoComplete="off" /></label>
        <label>Email<input name="email" type="email" maxLength={255} required autoComplete="off" /></label>
        <label>Temporary password<input name="password" type="password" required autoComplete="new-password" /></label>
        <label>Role<select name="role" defaultValue="HR"><option value="MANAGER">Manager</option><option value="ACCOUNTANT">Accountant</option><option value="HR">HR</option></select></label>
        <button className="button-primary compact" type="submit" disabled={creating}>{creating ? "Creating…" : "Create staff account"}</button>
        {feedback && <p className="staff-feedback" role="status">{feedback}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
      </form>
    </section>
    <section className="panel role-panel rbac-role-matrix">
      <div className="panel-heading"><div><div className="panel-title">Backend permission map</div><p>Role checks enforced by the existing API endpoints.</p></div></div>
      <div className="permission-list">{permissionRows.map(([label, roles]) => <div key={label}><span>{label}</span><strong className="permission-roles">{roles.join(" · ")}</strong></div>)}</div>
      <div className="rbac-role-cards">{(["ADMIN", "MANAGER", "ACCOUNTANT", "HR"] as UserRole[]).map(role => <article key={role} className={role === user.role ? "current-role" : ""}><Badge tone={statusTone(role)}>{role}</Badge><p>{roleDescriptions[role]}</p></article>)}</div>
    </section>
  </div>;
}
