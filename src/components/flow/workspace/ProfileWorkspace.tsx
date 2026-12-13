"use client";
import {SettingsEditor} from "./SettingsEditor";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, LoaderCircle, Mail, Phone, ShieldCheck, UserRound } from "lucide-react";

type ProfilePayload = {
  data?: {
    identity: { name: string; email: string; phone?: string | null; createdAt: string };
    workspace: { name: string; role: string; joinedAt: string };
    security: { mfaVerifiedForSession: boolean };
  };
  error?: { message?: string } | string;
};

function formatDate(value?: string | null) {
  if (!value) return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date);
}

export function ProfileWorkspace({ authConfigured }: { authConfigured: boolean }) {
  const [profile, setProfile] = useState<ProfilePayload["data"]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/profile", { cache: "no-store" }).then(async (response) => {
      const payload = await response.json() as ProfilePayload;
      if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : payload.error?.message ?? "Your profile could not be loaded.");
      if (active) setProfile(payload.data);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : "Your profile could not be loaded.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  return <main className="workspace-page profile-page">
    <header className="workspace-heading">
      <div><p className="eyebrow">Account</p><h1>Your profile.</h1><p>Your identity comes from your verified sign-in account. Workspace access is based on your active membership.</p></div>
      <span className="status-badge success"><ShieldCheck size={13} /> Protected account</span>
    </header>
    {error ? <section className="workspace-card"><p className="form-note" role="alert">{error}</p></section> : null}
    {loading ? <section className="workspace-card empty-state"><LoaderCircle className="spin" size={18} /><span>Loading your profile...</span></section> : null}
    {!loading && !error && profile ? <>
      <SettingsEditor onSave={values=>setProfile({...profile,identity:{...profile.identity,name:values.name!,phone:values.phone}})}/>
      <section className="workspace-main-grid profile-grid">
        <article className="workspace-card profile-card">
          <div className="workspace-card-header"><div><h2>Account identity</h2><p>Private details for your signed-in FLOW account</p></div><UserRound size={18} /></div>
          <dl className="profile-details">
            <div><dt>Name</dt><dd>{profile.identity.name || "Name not provided"}</dd></div>
            <div><dt>Email</dt><dd><Mail size={14} />{profile.identity.email}</dd></div>
            <div><dt>Phone</dt><dd><Phone size={14} />{profile.identity.phone || "Not provided"}</dd></div>
            <div><dt>Account created</dt><dd><CalendarDays size={14} />{formatDate(profile.identity.createdAt)}</dd></div>
          </dl>
          <p className="form-note">Name and email are managed by your verified FLOW account. Contact your organization administrator to change your role or workspace membership.</p>
        </article>
        <article className="workspace-card profile-card">
          <div className="workspace-card-header"><div><h2>Active workspace</h2><p>Your access in the selected workspace</p></div><ShieldCheck size={18} /></div>
          <dl className="profile-details">
            <div><dt>Workspace</dt><dd>{profile.workspace.name}</dd></div>
            <div><dt>Role</dt><dd>{profile.workspace.role.replaceAll("_", " ")}</dd></div>
            <div><dt>Member since</dt><dd><CalendarDays size={14} />{formatDate(profile.workspace.joinedAt)}</dd></div>
            <div><dt>Second factor</dt><dd>{profile.security.mfaVerifiedForSession ? "Verified for this session" : "Not verified for this session"}</dd></div>
          </dl>
          <div className="profile-actions"><Link className="button" href="/dashboard/security/sessions">Review active sessions</Link></div>
        </article>
      </section>
    </> : null}
    <section className="workspace-card profile-provider-settings">
      <div className="workspace-card-header"><div><h2>Manage sign-in details</h2><p>FLOW securely manages your password, verified email, sessions, and multi-factor settings.</p></div><ShieldCheck size={18} /></div>
      {authConfigured ? <div className="profile-actions"><Link className="button" href="/forgot-password">Reset password</Link><Link className="button" href="/dashboard/security/sessions">Manage sessions</Link><Link className="button" href="/auth/two-factor">Manage MFA</Link></div> : <p className="form-note">Authentication is not configured in this environment.</p>}
    </section>
  </main>;
}
