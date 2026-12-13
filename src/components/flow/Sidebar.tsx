"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { usePathname } from "next/navigation";
import type { RoleName } from "@/server/permissions/rbac";
import { Icon } from "./Icon";
import { FlowSignOutButton } from "@/components/flow/FlowSignOutButton";

type IconName =
  | "grid"
  | "wallet"
  | "receipt"
  | "check"
  | "chart"
  | "calendar"
  | "users"
  | "file"
  | "report"
  | "settings"
  | "shield"
  | "clock"
  | "building";
type NavItem = readonly [title: string, icon: IconName, href: string];
type NavGroupItems = readonly NavItem[];

const workspaceNavigation: Partial<
  Record<RoleName, readonly { label: string; items: NavGroupItems }[]>
> = {
  CLUB_ADMIN: [
    {
      label: "Workspace",
      items: [
        ["Overview", "grid", "/dashboard"],
        ["Contributions", "wallet", "/dashboard/dues"],
        ["Budgets", "chart", "/dashboard/budgets"],
        ["Events", "calendar", "/dashboard/events"],
      ],
    },
    {
      label: "Manage",
      items: [
        ["Transactions", "wallet", "/dashboard/transactions"],
        ["Approvals", "check", "/dashboard/approvals"],
        ["Members", "users", "/dashboard/members"],
        ["Sponsorships", "building", "/dashboard/sponsorships"],
        ["Documents", "file", "/dashboard/documents"],
        ["Reports", "report", "/dashboard/reports"],
      ],
    },
    {
      label: "Control",
      items: [
        ["Audit log", "clock", "/dashboard/audit"],
        ["Settings", "settings", "/dashboard/settings"],
        ["Security", "shield", "/dashboard/security"],
      ],
    },
  ],
  TREASURER: [
    {
      label: "Club finances",
      items: [
        ["Overview", "grid", "/dashboard"],
        ["Contributions", "wallet", "/dashboard/dues"],
        ["Transactions", "wallet", "/dashboard/transactions"],
        ["Approvals", "check", "/dashboard/approvals"],
        ["Budgets", "chart", "/dashboard/budgets"],
        ["Reimbursements", "receipt", "/dashboard/reimbursements"],
      ],
    },
    {
      label: "Club activities",
      items: [
        ["Events", "calendar", "/dashboard/events"],
        ["Sponsorships", "building", "/dashboard/sponsorships"],
        ["Documents", "file", "/dashboard/documents"],
        ["Reports", "report", "/dashboard/reports"],
      ],
    },
    {
      label: "Review",
      items: [
        ["Accounting", "check", "/dashboard/accounting"],
        ["Audit log", "clock", "/dashboard/audit"],
        ["Security", "shield", "/dashboard/security"],
      ],
    },
  ],
  PRESIDENT: [
    {
      label: "Oversight",
      items: [
        ["Overview", "grid", "/dashboard"],
        ["Contributions", "wallet", "/dashboard/dues"],
        ["Approvals", "check", "/dashboard/approvals"],
        ["Budgets", "chart", "/dashboard/budgets"],
        ["Reimbursements", "receipt", "/dashboard/reimbursements"],
      ],
    },
    {
      label: "Club records",
      items: [
        ["Members", "users", "/dashboard/members"],
        ["Transactions", "wallet", "/dashboard/transactions"],
        ["Events", "calendar", "/dashboard/events"],
        ["Sponsorships", "building", "/dashboard/sponsorships"],
        ["Documents", "file", "/dashboard/documents"],
        ["Reports", "report", "/dashboard/reports"],
        ["Audit log", "clock", "/dashboard/audit"],
      ],
    },
  ],
  SECRETARY: [
    {
      label: "Administration",
      items: [
        ["Overview", "grid", "/dashboard"],
        ["Events", "calendar", "/dashboard/events"],
        ["Members", "users", "/dashboard/members"],
        ["Documents", "file", "/dashboard/documents"],
        ["Reports", "report", "/dashboard/reports"],
      ],
    },
  ],
  FACULTY_COORDINATOR: [
    {
      label: "Faculty oversight",
      items: [
        ["Overview", "grid", "/dashboard"],
        ["Financial overview", "wallet", "/dashboard/transactions"],
        ["Reimbursements", "receipt", "/dashboard/reimbursements"],
        ["Contributions", "wallet", "/dashboard/dues"],
        ["Approvals", "check", "/dashboard/approvals"],
        ["Budgets", "chart", "/dashboard/budgets"],
        ["Events", "calendar", "/dashboard/events"],
        ["Documents", "file", "/dashboard/documents"],
        ["Reports", "report", "/dashboard/reports"],
        ["Audit log", "clock", "/dashboard/audit"],
      ],
    },
  ],
  MEMBER: [
    {
      label: "My club",
      items: [
        ["Overview", "grid", "/dashboard"],
        ["My contributions", "wallet", "/dashboard/dues"],
        ["My reimbursements", "receipt", "/dashboard/reimbursements"],
        ["Events", "calendar", "/dashboard/events"],
        ["My documents", "file", "/dashboard/documents"],
        ["Profile", "settings", "/dashboard/profile"],
      ],
    },
  ],
};

const platformNavigation: readonly { label: string; items: NavGroupItems }[] = [
  {
    label: "Platform",
    items: [
      ["Overview", "grid", "/admin/analytics"],
      ["Organizations", "building", "/admin/organizations"],
      ["Verification", "check", "/admin/verification"],
      ["Users", "users", "/admin/users"],
      ["Integrity checks", "report", "/admin/integrity"],
      ["Security", "shield", "/admin/security"],
    ],
  },
];

export function navigationFor(role: RoleName) {
  return role === "PLATFORM_ADMIN" ? platformNavigation : (workspaceNavigation[role] ?? []);
}

function NavGroup({
  label,
  items,
  collapsed,
}: {
  label: string;
  items: NavGroupItems;
  collapsed: boolean;
}) {
  const pathname = usePathname();
  return (
    <div className="nav-section">
      <div className="nav-label">{label}</div>
      <ul className="nav-list">
        {items.map(([title, icon, href]) => (
          <li key={title}>
            <Link
              aria-label={title}
              aria-current={
                pathname === href || (pathname.startsWith(href + "/") && href !== "/dashboard")
                  ? "page"
                  : undefined
              }
              prefetch={false}
              className={`nav-item${pathname === href || (href !== "/dashboard" && href !== "/admin/analytics" && pathname.startsWith(href + "/")) ? " active" : ""}`}
              href={href}
              title={collapsed ? title : undefined}
            >
              <span className="nav-icon">
                <Icon name={icon} size={15} />
              </span>
              <span>{title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "U"
  );
}

function roleLabel(role: RoleName) {
  return role
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function Sidebar({
  collapsed,
  onToggle,
  scope,
  role,
  organizationName,
  userName,
  userEmail,
  authConfigured,
  mobile = false,
}: {
  mobile?: boolean;
  collapsed: boolean;
  onToggle: () => void;
  scope: "workspace" | "platform";
  role: RoleName;
  organizationName?: string;
  userName: string;
  userEmail?: string;
  authConfigured: boolean;
}) {
  const groups = scope === "platform" ? platformNavigation : navigationFor(role);
  return (
    <aside className={`flow-sidebar${collapsed ? " collapsed" : ""}`}>
      <Link
        prefetch={false}
        className="brand"
        href={scope === "platform" ? "/admin/analytics" : "/dashboard"}
        aria-label="FLOW home"
      >
        <span className="brand-mark">F</span>
        <span className="brand-name">
          FLO<span>W</span>
        </span>
      </Link>
      <button
        className="sidebar-collapse"
        type="button"
        onClick={onToggle}
        aria-label={
          mobile ? "Close navigation" : collapsed ? "Expand navigation" : "Collapse navigation"
        }
      >
        {mobile ? (
          <X size={18} />
        ) : collapsed ? (
          <PanelLeftOpen size={16} />
        ) : (
          <PanelLeftClose size={16} />
        )}
      </button>
      {scope === "workspace" ? (
        <Link prefetch={false} className="workspace-switcher" href="/auth/workspaces">
          <span className="workspace-label">Active club</span>
          <span className="workspace-name">
            {organizationName ?? "Choose club"}
            <small>
              <Icon name="chevron" size={13} />
            </small>
          </span>
        </Link>
      ) : (
        <div className="workspace-switcher platform-scope">
          <span className="workspace-label">Secure scope</span>
          <span className="workspace-name">Platform operations</span>
        </div>
      )}
      <nav aria-label="Main">
        {groups.map((group) => (
          <NavGroup
            label={group.label}
            items={group.items}
            collapsed={collapsed}
            key={group.label}
          />
        ))}
      </nav>
      <div className="sidebar-spacer" />
      <div className="security-card">
        <div className="security-card-top">
          <span className="pulse" />
          Protected session
        </div>
        <p>
          {scope === "platform"
            ? "Global access is separately authorized."
            : `${roleLabel(role)} access · ${organizationName ?? "Workspace"}`}
        </p>
      </div>
      <Link
        prefetch={false}
        className="profile"
        aria-label={scope === "platform" ? "Switch workspace" : "My profile"}
        href={scope === "platform" ? "/auth/workspaces" : "/dashboard/profile"}
      >
        <span className="avatar">{initials(userName)}</span>
        <span className="profile-copy">
          <strong>{userName}</strong>
          <span>{scope === "platform" ? "Platform Admin" : roleLabel(role)}</span>
          {userEmail && <small>{userEmail}</small>}
        </span>
        <span className="profile-more">
          <Icon name="dots" size={15} />
        </span>
      </Link>
      {authConfigured ? <FlowSignOutButton /> : null}
    </aside>
  );
}
