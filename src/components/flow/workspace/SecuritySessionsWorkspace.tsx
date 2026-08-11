"use client";

import { CheckCircle2, Monitor, Smartphone, XCircle } from "lucide-react";
import { useState } from "react";

const initialSessions = [
  { id: "session-1", device: "Chrome on Windows", location: "New Delhi, India", lastActive: "Active now", current: true, icon: Monitor },
  { id: "session-2", device: "Safari on iPhone", location: "New Delhi, India", lastActive: "Yesterday at 18:42", current: false, icon: Smartphone },
  { id: "session-3", device: "Chrome on macOS", location: "New Delhi, India", lastActive: "12 days ago", current: false, icon: Monitor },
];

export function SecuritySessionsWorkspace() {
  const [sessions, setSessions] = useState(initialSessions);
  const revoke = (id: string) => setSessions((current) => current.filter((session) => session.id !== id));
  return <main className="workspace-page security-sessions-page"><header className="workspace-heading"><div><p className="eyebrow">Security center</p><h1>Review active sessions.</h1><p>Revoke access from a device you no longer recognize. The current session cannot be revoked here.</p></div><span className="status-badge success"><CheckCircle2 size={12} /> MFA protected</span></header><section className="workspace-card sessions-card"><div className="workspace-card-header"><div><h2>Signed-in devices</h2><p>{sessions.length} trusted sessions associated with your identity</p></div></div><div className="session-list">{sessions.map((session) => { const SessionIcon = session.icon; return <article key={session.id}><span className="session-icon"><SessionIcon size={17} /></span><span><strong>{session.device}</strong><small>{session.location} · {session.lastActive}</small></span>{session.current ? <span className="status-badge success">Current</span> : <button className="button" type="button" onClick={() => revoke(session.id)}><XCircle size={13} /> Revoke</button>}</article>; })}</div></section></main>;
}
