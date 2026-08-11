"use client";

import { Activity, ArrowUpRight, CheckCircle2, ChevronRight, Database, ShieldAlert, UsersRound } from "lucide-react";
import { useState } from "react";

const sections = ["Overview", "Organizations", "Verification queue", "Security signals"];
const rows = [
  { name: "Enactus Delhi", owner: "Aditi Sharma", members: "34", status: "Healthy", activity: "2m ago" },
  { name: "TEDxDTU", owner: "Nisha Kapoor", members: "21", status: "Review needed", activity: "18m ago" },
  { name: "E-Cell NSUT", owner: "Rahul Mehta", members: "48", status: "Healthy", activity: "41m ago" },
];

export function AdminPage({ title, description }: { title: string; description: string }) {
  const [activeSection, setActiveSection] = useState("Overview");

  return (
    <main className="admin-shell">
      <header className="admin-heading">
        <div><p className="eyebrow">Platform administration</p><h1>{title}</h1><p>{description}</p></div>
        <span className="admin-secure-badge"><ShieldAlert size={13} /> Restricted console</span>
      </header>
      <nav className="admin-tabs">{sections.map((section) => <button type="button" className={activeSection === section ? "active" : ""} key={section} onClick={() => setActiveSection(section)}>{section}</button>)}</nav>
      <section className="admin-stat-grid">
        <article><span><Database size={14} />Active organizations</span><strong>128</strong><small><ArrowUpRight size={11} />12.4% this quarter</small></article>
        <article><span><UsersRound size={14} />Verified members</span><strong>4,892</strong><small><ArrowUpRight size={11} />8.1% this month</small></article>
        <article><span><Activity size={14} />Platform availability</span><strong>99.98%</strong><small><CheckCircle2 size={11} />All systems operational</small></article>
        <article><span><ShieldAlert size={14} />Open signals</span><strong>03</strong><small className="warning"><ShieldAlert size={11} />Requires review</small></article>
      </section>
      <section className="admin-content-grid">
        <article className="panel admin-table-panel">
          <div className="panel-header"><div><h2 className="panel-title">{activeSection}</h2><p className="panel-subtitle">Scoped operational view with redacted member data</p></div><button className="quiet-button" type="button">Export view</button></div>
          <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Organization</th><th>Owner</th><th>Members</th><th>Status</th><th>Last activity</th><th /></tr></thead><tbody>{rows.map((row) => <tr key={row.name}><td><strong>{row.name}</strong><small>Verified student workspace</small></td><td>{row.owner}</td><td>{row.members}</td><td><span className={"status-badge " + (row.status === "Healthy" ? "success" : "pending")}>{row.status}</span></td><td>{row.activity}</td><td><button className="row-action" type="button" aria-label={"Open " + row.name}><ChevronRight size={14} /></button></td></tr>)}</tbody></table></div>
        </article>
        <aside className="panel admin-health-panel">
          <div className="panel-header"><div><h2 className="panel-title">Control posture</h2><p className="panel-subtitle">Across all tenant workspaces</p></div></div>
          <div className="admin-health-score"><strong>96</strong><span>/100</span><small>Strong</small></div>
          <div className="admin-control-list"><div><span>MFA coverage</span><strong>94%</strong><i><b style={{ width: "94%" }} /></i></div><div><span>Verification SLA</span><strong>91%</strong><i><b style={{ width: "91%" }} /></i></div><div><span>Audit freshness</span><strong>99%</strong><i><b style={{ width: "99%" }} /></i></div></div>
          <button className="button primary admin-full-button" type="button">Open control center <ArrowUpRight size={13} /></button>
        </aside>
      </section>
    </main>
  );
}
