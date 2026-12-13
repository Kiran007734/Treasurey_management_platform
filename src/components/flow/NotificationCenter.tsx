"use client";

import type { RoleName } from "@/server/permissions/rbac";
import { CheckCheck, Clock3, ShieldCheck, CircleAlert, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  readAt?: string | null;
  resourceId?: string | null;
  resourceType?: string | null;
};
type Item = {
  id: string;
  category: string;
  title: string;
  detail: string;
  time: string;
  href: string;
  icon: typeof Clock3;
  unread: boolean;
};
type ApiResponse<T> = { data?: T; error?: { message?: string } };
const icons = { APPROVAL: Clock3, BUDGET: CircleAlert, SECURITY: ShieldCheck } as const;

function routeFor(item: Notification, role: RoleName) {
  if (!item.resourceId || !/^[a-z0-9-]+$/i.test(item.resourceId)) return "/dashboard";
  if (item.resourceType === "EVENT") return "/dashboard/events/" + item.resourceId;
  if (role !== "MEMBER" && item.resourceType === "BUDGET")
    return "/dashboard/budgets/" + item.resourceId;
  if (role !== "SECRETARY" && role !== "CLUB_ADMIN" && item.resourceType === "REIMBURSEMENT")
    return "/dashboard/reimbursements";
  if (item.resourceType === "DOCUMENT") return "/dashboard/documents";
  return role !== "MEMBER" && item.resourceType === "TRANSACTION"
    ? "/dashboard/transactions/" + item.resourceId
    : "/dashboard";
}

function toItems(items: Notification[], role: RoleName): Item[] {
  return items.map((item) => ({
    id: item.id,
    category: item.type,
    title: item.title,
    detail: item.message,
    time: new Date(item.createdAt).toLocaleString("en-IN"),
    href: routeFor(item, role),
    icon: icons[item.type as keyof typeof icons] ?? ShieldCheck,
    unread: !item.readAt,
  }));
}

export function NotificationCenter({
  open,
  onClose,
  enabled = true,
  role,
}: {
  role: RoleName;
  open: boolean;
  onClose: () => void;
  enabled?: boolean;
}) {
  const generation = useRef(0);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    setLoading(true);
    try {
      const response = await fetch("/api/notifications" + (page ? "?offset=" + page * 100 : ""), {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as ApiResponse<{
        items?: Notification[];
        more: boolean;
        unreadCount: number;
      }> | null;
      if (id !== generation.current) return;
      if (!response.ok || !Array.isArray(body?.data?.items))
        throw new Error(body?.error?.message ?? "Notifications could not be loaded.");
      setUnread(body.data.unreadCount);
      setMore(body.data.more);
      setNotifications(toItems(body?.data?.items ?? [], role));
      setError("");
    } catch {
      if (id === generation.current)
        setError("Notifications could not be loaded. Refresh to try again.");
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }, [role, page]);

  useEffect(() => {
    if (!open || !enabled) return;
    let active = true;
    const invalidate = () => {
      generation.current++;
    };
    const timer = window.setTimeout(() => {
      void refresh().catch((cause) => {
        if (active)
          setError(cause instanceof Error ? cause.message : "Notifications could not be loaded.");
      });
    }, 0);
    const source = new EventSource("/api/notifications/stream");
    source.addEventListener("notification", () => {
      if (!active) return;
      void refresh();
    });
    return () => {
      invalidate();
      active = false;
      window.clearTimeout(timer);
      source.close();
    };
  }, [enabled, open, refresh, role]);

  const mutate = async (body: { id?: string; action: "READ" | "MARK_ALL_READ" }) => {
    const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
    const csrfBody = (await csrfResponse.json().catch(() => null)) as ApiResponse<{
      token?: string;
    }> | null;
    const token = csrfBody?.data?.token;
    if (!csrfResponse.ok || !token)
      throw new Error("Your session could not issue a notification token.");
    const response = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "content-type": "application/json", "x-csrf-token": token },
      body: JSON.stringify(body),
    });
    const result = (await response.json().catch(() => null)) as ApiResponse<unknown> | null;
    if (!response.ok)
      throw new Error(result?.error?.message ?? "The notification change could not be saved.");
  };
  const markRead = async (id: string) => {
    try {
      await mutate({ id, action: "READ" });
      setNotifications((current) =>
        current.map((item) => (item.id === id ? { ...item, unread: false } : item)),
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The notification change could not be saved.",
      );
    }
  };
  const markAllRead = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await mutate({ action: "MARK_ALL_READ" });
      setUnread(0);
      setNotifications((current) => current.map((item) => ({ ...item, unread: false })));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The notification change could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  };

  return open ? (
    <aside className="notification-drawer" aria-label="Notifications">
      <header>
        <div>
          <span className="eyebrow">Stay in control</span>
          <h2>
            Notifications <small>{unread} new</small>
          </h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close notifications">
          <X size={17} />
        </button>
      </header>
      <div className="notification-toolbar">
        {enabled ? (
          <button
            type="button"
            disabled={saving || loading || !unread}
            onClick={() => void markAllRead()}
          >
            <CheckCheck size={14} />
            Mark all read
          </button>
        ) : null}
        <button type="button" disabled={!enabled || loading} onClick={() => void refresh()}>
          Refresh
        </button>
      </div>
      {!enabled ? (
        <p className="notification-empty">
          Workspace notifications are available after selecting a workspace.
        </p>
      ) : null}
      {enabled && loading && <p role="status">Loading notifications...</p>}
      {error ? (
        <p className="form-note" role="alert">
          {error}
        </p>
      ) : null}
      {enabled && (page > 0 || more) && (
        <div className="notification-toolbar">
          <button type="button" disabled={loading || page === 0} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>Page {page + 1}</span>
          <button type="button" disabled={loading || !more} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
      <div className="notification-list" key={page}>
        {notifications.map((item) => {
          const ItemIcon = item.icon;
          return (
            <Link
              prefetch={false}
              href={item.href}
              className={"notification-item" + (item.unread ? " unread" : "")}
              key={item.id}
              onClick={() => {
                if (item.unread) void markRead(item.id);
                onClose();
              }}
            >
              <span className="notification-icon">
                <ItemIcon size={16} />
              </span>
              <span>
                <strong>{item.title}</strong>
                <small>{item.detail}</small>
                <em>
                  {item.category} · {item.time}
                </em>
              </span>
              {item.unread ? <i aria-label="Unread" /> : null}
            </Link>
          );
        })}
        {enabled && !loading && !error && notifications.length === 0 ? (
          <p className="notification-empty">No notifications are recorded for this workspace.</p>
        ) : null}
      </div>
    </aside>
  ) : null;
}
