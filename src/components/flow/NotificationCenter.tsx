"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCheck, CircleAlert, Clock3, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const initialNotifications = [
  { id: "approval", category: "Approvals", title: "Travel reimbursement needs review", detail: "Rahul submitted a ₹8,650 claim", time: "8 min", href: "/approvals", icon: Clock3, unread: true },
  { id: "budget", category: "Budget", title: "Marketing is nearing its alert threshold", detail: "69% of the August allocation is used", time: "1 hr", href: "/budgets", icon: CircleAlert, unread: true },
  { id: "security", category: "Security", title: "No unusual sign-in activity", detail: "MFA is protecting sensitive actions", time: "Today", href: "/security", icon: ShieldCheck, unread: false },
];

type NotificationItem = { id: string; category: string; title: string; detail: string; time: string; href: string; icon: typeof Clock3; unread: boolean };

const icons = { APPROVAL: Clock3, BUDGET: CircleAlert, SECURITY: ShieldCheck } as const;

export function NotificationCenter({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [notifications, setNotifications] = useState<NotificationItem[]>(initialNotifications);
  const unread = useMemo(() => notifications.filter((notification) => notification.unread).length, [notifications]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void (async () => {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const body = await response.json() as { data?: { items?: Array<{ id: string; type: string; title: string; message: string; createdAt: string; readAt?: string | null; resourceId?: string | null }> } };
      const items = body.data?.items ?? [];
      if (items.length) setNotifications(items.map((item) => ({ id: item.id, category: item.type, title: item.title, detail: item.message, time: new Date(item.createdAt).toLocaleDateString("en-IN"), href: item.resourceId ? `/transactions/${item.resourceId}` : "/dashboard", icon: icons[item.type as keyof typeof icons] ?? ShieldCheck, unread: !item.readAt })));
    })(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const markRead = async (id: string) => {
    setNotifications((current) => current.map((notification) => notification.id === id ? { ...notification, unread: false } : notification));
    const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
    const csrf = csrfResponse.ok ? ((await csrfResponse.json()) as { data?: { token?: string } }).data?.token : undefined;
    await fetch("/api/notifications", { method: "PATCH", headers: { "content-type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: JSON.stringify({ id, action: "READ" }) });
  };

  const markAllRead = async () => {
    setNotifications((current) => current.map((notification) => ({ ...notification, unread: false })));
    const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
    const csrf = csrfResponse.ok ? ((await csrfResponse.json()) as { data?: { token?: string } }).data?.token : undefined;
    await fetch("/api/notifications", { method: "PATCH", headers: { "content-type": "application/json", ...(csrf ? { "x-csrf-token": csrf } : {}) }, body: JSON.stringify({ action: "MARK_ALL_READ" }) });
  };

  return <AnimatePresence>{open ? <motion.aside className="notification-drawer" initial={{ opacity: 0, x: 26 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 26 }} aria-label="Notifications">
    <header><div><span className="eyebrow">Stay in control</span><h2>Notifications <small>{unread} new</small></h2></div><button type="button" onClick={onClose} aria-label="Close notifications"><X size={17} /></button></header>
    <div className="notification-toolbar"><button type="button" onClick={() => void markAllRead()}><CheckCheck size={14} />Mark all read</button><Link href="/settings">Preferences</Link></div>
    <div className="notification-list">{notifications.map((notification) => { const ItemIcon = notification.icon; return <Link href={notification.href} className={`notification-item${notification.unread ? " unread" : ""}`} key={notification.id} onClick={() => markRead(notification.id)}><span className="notification-icon"><ItemIcon size={16} /></span><span><strong>{notification.title}</strong><small>{notification.detail}</small><em>{notification.category} · {notification.time}</em></span>{notification.unread ? <i aria-label="Unread" /> : null}</Link>; })}</div>
  </motion.aside> : null}</AnimatePresence>;
}
