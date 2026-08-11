"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { CommandPalette } from "@/components/flow/CommandPalette";
import { NotificationCenter } from "@/components/flow/NotificationCenter";
import { Sidebar } from "@/components/flow/Sidebar";
import { Topbar } from "@/components/flow/Topbar";

export function DashboardShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  return <div className={`flow-shell${collapsed ? " sidebar-collapsed" : ""}`}><Sidebar collapsed={collapsed} onToggle={() => setCollapsed((current) => !current)} /><div className="flow-main"><Topbar onOpenCommand={() => setCommandOpen(true)} onOpenNotifications={() => setNotificationsOpen((current) => !current)} />{children}</div><CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} /><NotificationCenter open={notificationsOpen} onClose={() => setNotificationsOpen(false)} /></div>;
}
