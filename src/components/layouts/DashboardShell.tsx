"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { X } from "lucide-react";
import { CommandPalette } from "@/components/flow/CommandPalette";
import { NotificationCenter } from "@/components/flow/NotificationCenter";
import { Sidebar } from "@/components/flow/Sidebar";
import { Topbar } from "@/components/flow/Topbar";
import { Surface } from "@/components/flow/Surface";
import { FlowSignOutButton } from "@/components/flow/FlowSignOutButton";
import type { RoleName } from "@/server/permissions/rbac";

export function DashboardShell({
  children,
  role,
  userName,
  userEmail,
  organizationName,
  authConfigured,
  scope = "workspace",
}: {
  children: ReactNode;
  role: RoleName;
  userName: string;
  userEmail?: string;
  organizationName?: string;
  authConfigured: boolean;
  scope?: "workspace" | "platform";
}) {
  const pathname = usePathname();
  const [collapsed, toggle] = useState(false);
  const [panel, open] = useState<"menu" | "search" | "profile" | "notifications" | null>(null);
  const close = useCallback(() => open(null), []);
  const search = useCallback(() => open("search"), []);
  useEffect(() => {
    const id = requestAnimationFrame(close);
    return () => cancelAnimationFrame(id);
  }, [pathname, close]);
  const club = scope === "workspace";
  const props = { scope, role, userName, userEmail, organizationName, authConfigured };
  return (
    <div className={"flow-shell" + (collapsed ? " sidebar-collapsed" : "")}>
      <a className="skip-flow" href="#flow-content">
        Skip to content
      </a>
      <Sidebar {...props} collapsed={collapsed} onToggle={() => toggle((v) => !v)} />
      <div className="flow-main">
        <Topbar
          {...props}
          onOpenCommand={search}
          onOpenNotifications={() => open("notifications")}
          menu={() => open("menu")}
          profile={() => open("profile")}
        />
        <div id="flow-content" tabIndex={-1}>
          {children}
        </div>
      </div>
      {panel === "menu" && (
        <Surface kind="mobile-nav" title="Navigation" close={close}>
          <div
            onClick={(e) => {
              if ((e.target as Element).closest("a")) close();
            }}
          >
            <Sidebar {...props} collapsed={false} onToggle={close} mobile />
          </div>
        </Surface>
      )}
      {panel === "search" && (
        <Surface kind="search-panel" title="Search FLOW" close={close}>
          <CommandPalette role={role} open onClose={close} />
        </Surface>
      )}
      {panel === "notifications" && club && (
        <Surface kind="inbox-panel" title="Notifications" close={close}>
          <NotificationCenter open role={role} onClose={close} />
        </Surface>
      )}
      {panel === "profile" && (
        <Surface kind="profile-panel" title="Your account" close={close}>
          <section>
            <button type="button" aria-label="Close profile" onClick={close}>
              <X size={17} />
            </button>
            <strong>{userName}</strong>
            <small>{userEmail}</small>
            <p>
              {organizationName} &middot; {role.replaceAll("_", " ").toLowerCase()}
            </p>
            {club && (
              <>
                <Link href="/dashboard/profile">My profile</Link>
                <Link href="/dashboard/security/sessions">My sessions</Link>
              </>
            )}
            <Link href="/auth/workspaces">Switch workspace</Link>
            {authConfigured && <FlowSignOutButton />}
          </section>
        </Surface>
      )}
    </div>
  );
}
