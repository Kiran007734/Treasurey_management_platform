"use client";

import { Activity, ArrowDown, Building2, CircleAlert, RefreshCw, Search, ShieldAlert, UsersRound } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export type PlatformAdminView = "analytics" | "organizations" | "verification" | "users" | "security";
type Organization = { id: string; name: string; institution: string; slug: string; status: string; verificationStatus: string; createdAt: string; _count?: { memberships?: number } };
type PlatformUser = { id: string; name: string; email: string; isActive: boolean; lastLoginAt?: string | null; createdAt: string; platformAdminGrant?: { revokedAt?: string | null } | null; _count?: { memberships?: number } };
type Incident = { id: string; type: string; severity: string; status: string; summary: string; detectedAt: string; organization?: { name: string; slug: string } };
type ApiResponse = { data?: unknown; error?: { message?: string } };

const titles: Record<PlatformAdminView, string> = {
  analytics: "Platform analytics",
  organizations: "Organizations",
  verification: "Verification queue",
  users: "Platform users",
  security: "Security operations",
};

function dateLabel(value?: string | null) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function Stat({ label, value, detail, icon: IconComponent }: { label: string; value: string | number; detail: string; icon: typeof Building2 }) {
  return <article><span><IconComponent size={14} />{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}

export function PlatformAdminWorkspace({ view, description }: { view: PlatformAdminView; description: string }) {
  const [data, setData] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const [saving,setSaving]=useState(false);
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const reverificationFetch = async (url: string, init: RequestInit) => fetch(url, init);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    const path = view === "analytics" ? "/api/platform/overview"
      : view === "organizations" || view === "verification" ? "/api/platform/organizations?page=" + page + "&pageSize=20" + (view === "verification" ? "&verificationStatus=PENDING" : "") + (search ? "&q=" + encodeURIComponent(search) : "")
        : view === "users" ? "/api/platform/users?page=" + page + "&pageSize=20" + (search ? "&q=" + encodeURIComponent(search) : "")
          : "/api/platform/security";
    try {
      const response = await fetch(path, { cache: "no-store" });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok || body?.data === undefined) throw new Error(body?.error?.message ?? "Platform records could not be loaded.");
      if (id === requestId.current) setData(body.data);
    } catch (cause) {
      if (id !== requestId.current) return;
      setError(cause instanceof Error ? cause.message : "Platform records could not be loaded.");
      setData(null);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [page, search, view]);

  useEffect(() => {
    const invalidate = () => { requestId.current++; };
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => { invalidate(); window.clearTimeout(timer); };
  }, [load]);

  const organizationAction = async (organization: Organization, action: "VERIFY" | "REJECT" | "SUSPEND" | "REACTIVATE") => {
    if(saving)return;
    const requiresReason = action === "REJECT" || action === "SUSPEND";
    const reason = requiresReason ? window.prompt("Add the reason for this organization decision.")?.trim() : "";
    if (requiresReason && !reason) return;
    if (!window.confirm(action + " " + organization.name + "? " + (action === "VERIFY" ? "For a new club application, this assigns Club Admin to the founder. " : "") + "This decision will be recorded in the audit history.")) return;
    setSaving(true);setMessage(""); setActionError("");
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfBody = await csrfResponse.json().catch(() => null) as ApiResponse & { data?: { token?: string } };
      const token = csrfBody.data?.token;
      if (!csrfResponse.ok || !token) throw new Error("Your session could not issue a mutation token.");
      const response = await reverificationFetch("/api/platform/organizations", { method: "PATCH", headers: { "content-type": "application/json", "x-csrf-token": token }, body: JSON.stringify({ organizationId: organization.id, action, reason }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "The organization action could not be saved.");
      setMessage("Organization decision recorded.");
      await load();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "The organization action could not be saved.");
    } finally {setSaving(false);}
  };

  const incidentAction = async (incident: Incident) => {
    const nextStatus = incident.status === "OPEN" ? "INVESTIGATING" : incident.status === "INVESTIGATING" ? "CONTAINED" : incident.status === "CONTAINED" ? "RESOLVED" : incident.status === "RESOLVED" ? "CLOSED" : null;
    if (!nextStatus || saving) return;
    const reason = window.prompt("Add the reason for this security status change.")?.trim();
    if (!reason) return;
    setSaving(true);setMessage(""); setActionError("");
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfBody = await csrfResponse.json().catch(() => null) as ApiResponse & { data?: { token?: string } };
      const token = csrfBody.data?.token;
      if (!csrfResponse.ok || !token) throw new Error("Your session could not issue a mutation token.");
      const response = await reverificationFetch("/api/platform/security", { method: "PATCH", headers: { "content-type": "application/json", "x-csrf-token": token }, body: JSON.stringify({ incidentId: incident.id, status: nextStatus, reason }) });
      const body = await response.json().catch(() => null) as ApiResponse | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "The incident status could not be saved.");
      setMessage("Security incident update recorded.");
      await load();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "The incident status could not be saved.");
    } finally {setSaving(false);}
  };

  const overview = data as { metrics?: Record<string, number>; health?: { ready?: boolean; checks?: Record<string, boolean> }; jobs?: Record<string, number> } | null;
  const organizations = (data as { items?: Organization[] } | null)?.items ?? [];
  const users = (data as { items?: PlatformUser[] } | null)?.items ?? [];
  const incidents = Array.isArray(data) ? data as Incident[] : [];
  const paged = (data as { page?: number; pageSize?: number; total?: number } | null) ?? {};

  return <main className="admin-shell">
    <header className="admin-heading"><div><p className="eyebrow">Platform administration</p><h1>{titles[view]}</h1><p>{description}</p></div><span className="admin-secure-badge"><ShieldAlert size={13} /> Restricted console</span></header>
    {actionError && <p role="alert">{actionError}</p>}
    {message ? <p className="form-note" role="status">{message}</p> : null}
    {view === "analytics" && overview?.metrics ? <>
      <section className="admin-stat-grid">
        <Stat label="Organizations" value={overview.metrics.organizations ?? 0} detail={(overview.metrics.pendingVerification ?? 0) + " awaiting verification"} icon={Building2} />
        <Stat label="Active organizations" value={overview.metrics.activeOrganizations ?? 0} detail="Current active or approved workspaces" icon={Activity} />
        <Stat label="Active users" value={overview.metrics.activeUsers ?? 0} detail={(overview.metrics.users ?? 0) + " total accounts"} icon={UsersRound} />
        <Stat label="Open security incidents" value={overview.metrics.openIncidents ?? 0} detail={(overview.metrics.transactions ?? 0) + " saved transactions"} icon={CircleAlert} />
      </section>
      <section className="workspace-card"><div className="panel-header"><div><h2 className="panel-title">Service readiness</h2><p className="panel-subtitle">Configuration signals from this running environment</p></div><button type="button" className="quiet-button" onClick={() => void load()}><RefreshCw size={14} /> Refresh</button></div>
        <div className="admin-control-list"><div><span>Overall readiness</span><strong>{overview.health?.ready ? "Ready" : "Needs configuration"}</strong></div>{Object.entries(overview.health?.checks ?? {}).map(([name, ready]) => <div key={name}><span>{name}</span><strong>{ready ? "Configured" : "Missing configuration"}</strong></div>)}{Object.entries(overview.jobs ?? {}).map(([name, count]) => <div key={"jobs-" + name}><span>{name} jobs</span><strong>{count}</strong></div>)}</div>
      </section>
    </> : null}
    {(view === "organizations" || view === "verification" || view === "users") ? <>
      <div className="filter-bar admin-search"><label><Search size={15} /><input aria-label={view === "users" ? "Search users" : "Search organizations"} value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} placeholder={"Search " + (view === "users" ? "users" : "organizations")} /></label><button type="button" onClick={() => { setSearch(""); setPage(1); }}>Clear</button><button type="button" onClick={() => void load()}><RefreshCw size={14} /> Refresh</button></div>
      <section className="panel admin-table-panel"><div className="panel-header"><div><h2 className="panel-title">{view === "verification" ? "Pending verification" : titles[view]}</h2><p className="panel-subtitle">{view === "users" ? "Identity and membership counts from the platform database" : "Workspace records from the platform database"}</p></div></div>
        <div className="data-table-wrap"><table className="data-table"><thead>{view === "users" ? <tr><th>User</th><th>Memberships</th><th>Account</th><th>Platform grant</th><th>Last login</th></tr> : <tr><th>Organization</th><th>Institution</th><th>Members</th><th>Status</th><th>Verification</th><th>Created</th><th>Actions</th></tr>}</thead>
          <tbody>{view === "users" ? users.map((user) => <tr key={user.id}><td><strong>{user.name}</strong><small>{user.email}</small></td><td>{user._count?.memberships ?? 0}</td><td>{user.isActive ? "Active" : "Disabled"}</td><td>{user.platformAdminGrant && !user.platformAdminGrant.revokedAt ? "Granted" : "No grant"}</td><td>{dateLabel(user.lastLoginAt)}</td></tr>) : organizations.map((organization) => <tr key={organization.id}><td><strong>{organization.name}</strong><small>{organization.slug}</small></td><td>{organization.institution || "—"}</td><td>{organization._count?.memberships ?? 0}</td><td><span className="status-badge neutral">{organization.status}</span></td><td><span className={"status-badge " + (organization.verificationStatus === "APPROVED" ? "success" : "pending")}>{organization.verificationStatus}</span></td><td>{dateLabel(organization.createdAt)}</td><td><div className="admin-row-actions">{organization.verificationStatus === "PENDING" ? <><button type="button" disabled={saving} onClick={() => void organizationAction(organization, "VERIFY")}>Verify</button><button type="button" disabled={saving} onClick={() => void organizationAction(organization, "REJECT")}>Reject</button></> : organization.status === "ACTIVE" ? <button type="button" disabled={saving} onClick={() => void organizationAction(organization, "SUSPEND")}>Suspend</button> : organization.status === "SUSPENDED" ? <button type="button" disabled={saving} onClick={() => void organizationAction(organization, "REACTIVATE")}>Reactivate</button> : "—"}</div></td></tr>)}
          {view === "users" && users.length === 0 || view !== "users" && organizations.length === 0 ? <tr><td colSpan={view === "users" ? 5 : 7}>No matching platform records.</td></tr> : null}</tbody>
        </table></div>
        <footer className="table-footer"><span>Page {paged.page ?? page} · {paged.total ?? 0} records</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button><button type="button" disabled={page * (paged.pageSize ?? 20) >= (paged.total ?? 0)} onClick={() => setPage((current) => current + 1)}>Next</button></div></footer>
      </section>
    </> : null}
    {view === "security" ? <section className="panel admin-table-panel"><div className="panel-header"><div><h2 className="panel-title">Security incidents</h2><p className="panel-subtitle">Cross-workspace incidents and audited status changes</p></div><button type="button" className="quiet-button" onClick={() => void load()}><RefreshCw size={14} /> Refresh</button></div>
      <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Incident</th><th>Workspace</th><th>Severity</th><th>Status</th><th>Detected</th><th>Action</th></tr></thead><tbody>{incidents.map((incident) => <tr key={incident.id}><td><strong>{incident.type}</strong><small>{incident.summary}</small></td><td>{incident.organization?.name ?? "Workspace removed"}</td><td>{incident.severity}</td><td><span className="status-badge pending">{incident.status}</span></td><td>{dateLabel(incident.detectedAt)}</td><td>{incident.status === "CLOSED" ? "Complete" : <button type="button" disabled={saving} onClick={() => void incidentAction(incident)}>Advance status <ArrowDown size={12} /></button>}</td></tr>)}{incidents.length === 0 ? <tr><td colSpan={6}>No security incidents are recorded.</td></tr> : null}</tbody></table></div>
    </section> : null}
    {loading ? <p className="dashboard-load-state"><RefreshCw className="portal-spinner" size={16} /> Loading current platform records…</p> : null}
    {!loading && error ? <section className="workspace-card" role="alert"><strong>Platform data could not be loaded</strong><p>{error}</p><button type="button" className="button primary" onClick={() => void load()}>Try again</button></section> : null}
  </main>;
}
