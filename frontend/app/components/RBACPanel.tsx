"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createStaffAccount, getStaffAccounts, type AuthUser, type UserRole } from "../fleetApi";
import { roleDescriptions } from "../lib/constants";
import { statusTone } from "../lib/utils";
import { Avatar } from "./Avatar";
import { Badge } from "./Badge";

export function RBACPanel({ user, notify }: { user: AuthUser; notify: (message: string) => void }) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(user.role === "ADMIN");
  const [usersError, setUsersError] = useState("");
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function refreshUsers() {
    if (user.role !== "ADMIN") return;
    setLoadingUsers(true);
    setUsersError("");
    try {
      setUsers(await getStaffAccounts());
    } catch (reason) {
      setUsersError(reason instanceof Error ? reason.message : "Could not load user accounts.");
    } finally {
      setLoadingUsers(false);
    }
  }

  useEffect(() => { void refreshUsers(); }, [user.role]);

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
      await refreshUsers();
      notify("Staff account created.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the staff account.");
    } finally {
      setCreating(false);
    }
  }

  return <div className="rbac-layout">
    <section className="panel data-panel users-panel">
      <div className="panel-heading"><div><div className="panel-title">{user.role === "ADMIN" ? "User accounts" : "Signed-in account"}</div><p>{user.role === "ADMIN" ? "All accounts created in this workspace." : "Identity and role for your current account."}</p></div></div>
      {user.role === "ADMIN" ? <>
        {loadingUsers && <div className="empty-state"><p>Loading user accounts…</p></div>}
        {!loadingUsers && usersError && <div className="dashboard-data-state" role="alert"><strong>Could not load users</strong><span>{usersError}</span><button className="button-secondary compact" onClick={() => void refreshUsers()}>Try again</button></div>}
        {!loadingUsers && !usersError && users.length === 0 && <div className="empty-state"><p>No user accounts found.</p></div>}
        {!loadingUsers && !usersError && users.length > 0 && <div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Account details</th></tr></thead><tbody>{users.map(account => <tr key={account.user_id}><td><div className="person-cell"><Avatar initials={account.username.split(/[\s._-]+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "U"} /><strong>{account.username}</strong></div></td><td>{account.email}</td><td><Badge tone={statusTone(account.role)}>{account.role}</Badge></td><td>{roleDescriptions[account.role]}</td></tr>)}</tbody></table></div>}
      </> : <>
        <div className="current-user-row"><Avatar initials={user.username.split(/[\s._-]+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "U"} /><div><strong>{user.username}</strong><small>{user.email}</small></div><Badge tone={statusTone(user.role)}>{user.role}</Badge></div>
        <p>{roleDescriptions[user.role]}</p>
      </>}
    </section>
    {user.role === "ADMIN" && <section className="panel role-panel">
      <div className="panel-heading"><div><div className="panel-title">Create staff account</div><p>Add a user and assign their workspace role.</p></div></div>
      <form className="staff-create-form" onSubmit={submitStaff}>
        <label>Username<input name="username" minLength={1} maxLength={50} required autoComplete="off" /></label>
        <label>Email<input name="email" type="email" maxLength={255} required autoComplete="off" /></label>
        <label>Temporary password<input name="password" type="password" required autoComplete="new-password" /></label>
        <label>Role<select name="role" defaultValue="HR"><option value="MANAGER">Manager</option><option value="ACCOUNTANT">Accountant</option><option value="HR">HR</option></select></label>
        <button className="button-primary compact" type="submit" disabled={creating}>{creating ? "Creating…" : "Create staff account"}</button>
        {feedback && <p className="staff-feedback" role="status">{feedback}</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
      </form>
    </section>}
  </div>;
}
