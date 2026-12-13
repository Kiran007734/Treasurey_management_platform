"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, LoaderCircle, Monitor, RefreshCw, Smartphone, Shield, XCircle } from "lucide-react";

type Session = { id: string; device: string; location: string; lastActiveAt: string; expiresAt: string; current: boolean; mobile: boolean };
type SessionsPayload = { data?: { sessions?: Session[] }; error?: { message?: string } | string };

function apiError(payload: SessionsPayload, fallback: string) {
  if (typeof payload.error === "string") return payload.error;
  return payload.error?.message ?? fallback;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function SecuritySessionsWorkspace() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    const response = await fetch("/api/security/sessions", { cache: "no-store" });
    const payload = await response.json() as SessionsPayload;
    if (!response.ok) throw new Error(apiError(payload, "Active sessions could not be loaded."));
    return payload.data?.sessions ?? [];
  }, []);

  useEffect(() => {
    let active = true;
    void fetchSessions().then((rows) => {
      if (active) setSessions(rows);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Active sessions could not be loaded.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchSessions]);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try { setSessions(await fetchSessions()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Active sessions could not be loaded."); }
    finally { setLoading(false); }
  };

  const revoke = async (id: string) => {
    if (busyId || !window.confirm("Sign out this device? It will need to sign in again.")) return;
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
      const csrfPayload = csrfResponse.ok ? await csrfResponse.json() as { data?: { token?: string } } : undefined;
      if (!csrfPayload?.data?.token) throw new Error("Your session could not issue a security token.");
      const response = await fetch("/api/security/sessions", {
        method: "DELETE",
        headers: { "content-type": "application/json", "x-csrf-token": csrfPayload.data.token },
        body: JSON.stringify({ sessionId: id }),
        cache: "no-store",
      });
      const payload = await response.json() as SessionsPayload;
      if (!response.ok) throw new Error(apiError(payload, "The session could not be revoked."));
      setSessions((current) => current.filter((session) => session.id !== id));
      setMessage("The selected session was revoked.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The session could not be revoked.");
    } finally {
      setBusyId(null);
    }
  };

  return <main className="workspace-page security-sessions-page">
    <header className="workspace-heading">
      <div><p className="eyebrow">Security center</p><h1>Review active sessions.</h1><p>Review active FLOW sessions and revoke any session you no longer recognize. The current session cannot be revoked here.</p></div>
      <span className="status-badge success"><CheckCircle2 size={12} /> FLOW managed</span>
    </header>
    <section className="workspace-card sessions-card">
      <div className="workspace-card-header">
        <div><h2>Signed-in devices</h2><p>{loading ? "Loading active sessions…" : `${sessions.length} active ${sessions.length === 1 ? "session" : "sessions"} for your identity`}</p></div>
        <button className="quiet-button" type="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={14} /> Refresh</button>
      </div>
      {error ? <p className="form-note" role="alert">{error}</p> : null}
      {message ? <p className="form-note" role="status">{message}</p> : null}
      <div className="session-list" aria-live="polite">
        {loading ? <div className="empty-state"><LoaderCircle className="spin" size={18} /><span>Checking active FLOW sessions…</span></div> : null}
        {!loading && !error && sessions.length === 0 ? <div className="empty-state"><Shield size={19} /><strong>No active sessions were returned</strong><span>Sign-in sessions appear here after a verified FLOW login.</span></div> : null}
        {!loading ? sessions.map((session) => {
          const SessionIcon = session.mobile ? Smartphone : session.device === "Device details unavailable" ? Shield : Monitor;
          return <article key={session.id}>
            <span className="session-icon"><SessionIcon size={17} /></span>
            <span><strong>{session.device}</strong><small>{session.location} · Last active {formatDate(session.lastActiveAt)}</small><small>Expires {formatDate(session.expiresAt)}</small></span>
            {session.current ? <span className="status-badge success">Current session</span> : <button className="button" type="button" disabled={busyId !== null} onClick={() => void revoke(session.id)}>{busyId === session.id ? <LoaderCircle className="spin" size={13} /> : <XCircle size={13} />} Revoke</button>}
          </article>;
        }) : null}
      </div>
    </section>
  </main>;
}
