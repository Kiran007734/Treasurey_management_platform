"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { Moon, Search, Sun, Menu } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { Icon } from "./Icon";

const routeTitles: Record<string, string> = {
  integrity: "Integrity checks",
  dues: "Contributions",
  accounting: "Accounting",
  dashboard: "Overview",
  transactions: "Transactions",
  approvals: "Approvals",
  budgets: "Budgets",
  events: "Events",
  reimbursements: "Reimbursements",
  sponsorships: "Sponsorships",
  documents: "Documents",
  reports: "Reports",
  ai: "AI insights",
  members: "Members",
  audit: "Audit log",
  settings: "Settings",
  security: "Security",
  profile: "Profile",
  analytics: "Platform overview",
  organizations: "Organizations",
  verification: "Verification",
  users: "Users",
};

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

export function Topbar({
  onOpenCommand,
  onOpenNotifications,
  userName,
  organizationName,
  menu,
  profile,
}: {
  organizationName?: string;
  menu: () => void;
  profile: () => void;
  onOpenCommand: () => void;
  onOpenNotifications: () => void;
  userName: string;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const pathname = usePathname();
  const [scope, key = "dashboard", sub] = pathname.split("/").filter(Boolean);
  const platform = scope === "admin";
  const home = platform ? "/admin/analytics" : "/dashboard";
  const title = routeTitles[key] ?? "Overview";
  const detail = sub
    ? (({ new: "New", invite: "Invite", sessions: "My sessions" } as Record<string, string>)[sub] ??
      "Details")
    : "";
  useEffect(() => {
    const openCommand = (event: KeyboardEvent) => {
      if (
        !document.querySelector("dialog[open]") &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        onOpenCommand();
      }
    };
    window.addEventListener("keydown", openCommand);
    return () => window.removeEventListener("keydown", openCommand);
  }, [onOpenCommand]);

  return (
    <header className="topbar">
      <button className="mobile-toggle" type="button" aria-label="Open navigation" onClick={menu}>
        <Menu size={20} />
      </button>
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link prefetch={false} href={home}>
          {organizationName || "Workspace"}
        </Link>
        <span>/</span>
        {detail ? (
          <>
            <Link prefetch={false} href={"/" + scope + "/" + key}>
              {title}
            </Link>
            <span>/</span>
          </>
        ) : null}
        <strong aria-current="page">{detail || title}</strong>
      </nav>
      <div className="top-actions">
        <button
          className="global-search"
          type="button"
          onClick={onOpenCommand}
          aria-label="Open global search"
        >
          <Search size={14} />
          <span>Search menu</span>
          <kbd>Ctrl K</kbd>
        </button>
        <button
          className="top-action theme-toggle"
          type="button"
          aria-label="Toggle color theme"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        >
          {resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        {!platform && (
          <button
            className="top-action"
            type="button"
            aria-label="Notifications"
            onClick={onOpenNotifications}
          >
            <Icon name="bell" size={14} />
          </button>
        )}
        <button
          type="button"
          onClick={profile}
          className="avatar top-avatar"
          aria-label="Open profile"
        >
          {initials(userName)}
        </button>
      </div>
    </header>
  );
}
