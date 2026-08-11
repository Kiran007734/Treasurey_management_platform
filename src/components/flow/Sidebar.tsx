"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

const primaryNav = [
  ["Overview", "grid", "/dashboard"], ["Treasury", "wallet", "/dashboard/transactions"], ["Approvals", "check", "/dashboard/approvals", "8"], ["Budgets", "chart", "/dashboard/budgets"], ["Events", "calendar", "/dashboard/events"],
] as const;
const secondaryNav = [
  ["Reimbursements", "receipt", "/dashboard/reimbursements"], ["Sponsorships", "building", "/dashboard/sponsorships"], ["Documents", "file", "/dashboard/documents"], ["Reports", "report", "/dashboard/reports"], ["AI insights", "chart", "/dashboard/ai"], ["Members", "users", "/dashboard/members"],
] as const;
const tertiaryNav = [["Audit log", "clock", "/dashboard/audit"], ["Settings", "settings", "/dashboard/settings"], ["Security", "shield", "/dashboard/security"]] as const;

function NavGroup({ label, items, collapsed }: { label: string; items: readonly (readonly [string, "grid" | "wallet" | "receipt" | "check" | "chart" | "calendar" | "users" | "file" | "report" | "settings" | "shield" | "clock" | "building", string, (string | undefined)?])[]; collapsed: boolean }) {
  const pathname = usePathname();
  return <div className="nav-section"><div className="nav-label">{label}</div><ul className="nav-list">{items.map(([title, icon, href, badge]) => <li key={title}><Link className={`nav-item${pathname === href || (href !== "/dashboard" && pathname.startsWith(href)) ? " active" : ""}`} href={href} title={collapsed ? title : undefined}><span className="nav-icon"><Icon name={icon} size={15} /></span><span>{title}</span>{badge ? <span className="nav-badge">{badge}</span> : null}</Link></li>)}</ul></div>;
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return <aside className={`flow-sidebar${collapsed ? " collapsed" : ""}`}>
    <Link className="brand" href="/" aria-label="FLOW home"><span className="brand-mark">F</span><span className="brand-name">FLO<span>W</span></span></Link>
    <button className="sidebar-collapse" type="button" onClick={onToggle} aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}>{collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}</button>
    <button className="workspace-switcher" type="button"><span className="workspace-label">Workspace</span><span className="workspace-name">Enactus Delhi <small><Icon name="chevron" size={13} /></small></span></button>
    <NavGroup label="Workspace" items={primaryNav} collapsed={collapsed} />
    <NavGroup label="Manage" items={secondaryNav} collapsed={collapsed} />
    <NavGroup label="Control" items={tertiaryNav} collapsed={collapsed} />
    <div className="sidebar-spacer" />
    <div className="security-card"><div className="security-card-top"><span className="pulse" />Workspace secured</div><p>Last security review<br />10 Aug 2026 · 09:42 IST</p></div>
    <div className="profile"><span className="avatar">AS</span><span className="profile-copy"><strong>Aditi Sharma</strong><span>Treasurer</span></span><span className="profile-more"><Icon name="dots" size={15} /></span></div>
  </aside>;
}
