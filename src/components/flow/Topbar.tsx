"use client";

import { Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

export function Topbar({ onOpenCommand, onOpenNotifications }: { onOpenCommand: () => void; onOpenNotifications: () => void }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const openCommand = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenCommand();
      }
    };
    window.addEventListener("keydown", openCommand);
    return () => window.removeEventListener("keydown", openCommand);
  }, [onOpenCommand]);

  return <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><span className="crumb-separator">/</span><strong>Overview</strong></div><div className="top-actions"><button className="global-search" type="button" onClick={onOpenCommand} aria-label="Open global search"><Search size={14} /><span>Search anything</span><kbd>Cmd K</kbd></button><button className="top-action theme-toggle" type="button" aria-label="Toggle color theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>{mounted && resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}</button><button className="top-action" type="button" aria-label="Notifications" onClick={onOpenNotifications}><Icon name="bell" size={14} /><span className="notification-dot" /></button><span className="avatar top-avatar">AS</span></div></header>;
}
