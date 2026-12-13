"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, LoaderCircle, ShieldAlert } from "lucide-react";
import { getPortalForRole } from "@/server/auth/portals";

type WorkspaceChoice = { membershipId: string; organizationName: string; organizationSlug: string; role: string };
type SessionPayload = { data?: { workspaces?: WorkspaceChoice[]; platformAdmin?: boolean; portals?: Array<{ slug: string; title: string }> } };
type ActionPayload = { data?: { redirectTo?: string; selectionRequired?: boolean; choices?: WorkspaceChoice[] }; error?: { code?: string; message?: string } };

async function acceptInvitation(token: string) {
  const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
  const csrfPayload = csrfResponse.ok ? await csrfResponse.json() as { data?: { token?: string } } : undefined;
  const response = await fetch("/api/members/invitations/accept", {
    method: "POST",
    headers: { "content-type": "application/json", ...(csrfPayload?.data?.token ? { "x-csrf-token": csrfPayload.data.token } : {}) },
    body: JSON.stringify({ token }),
    cache: "no-store",
  });
  const payload = await response.json() as ActionPayload;
  return { response, payload };
}

async function selectPortal(portal: string, membershipId?: string) {
  const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
  const csrfPayload = csrfResponse.ok ? await csrfResponse.json() as { data?: { token?: string } } : undefined;
  return fetch("/api/auth/portal", {
    method: "POST",
    headers: { "content-type": "application/json", ...(csrfPayload?.data?.token ? { "x-csrf-token": csrfPayload.data.token } : {}) },
    body: JSON.stringify({ portal, ...(membershipId ? { membershipId } : {}) }),
    cache: "no-store",
  });
}

export function PortalCompletion({ portalSlug }: { portalSlug: string }) {
  const router = useRouter();
  const [choices, setChoices] = useState<WorkspaceChoice[]>([]);
  const [allowedPortals, setAllowedPortals] = useState<Array<{ slug: string; title: string }>>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
      if (!sessionResponse.ok) { if (active) setError("Your sign-in session could not be confirmed. Please sign in again."); return; }
      const session = await sessionResponse.json() as SessionPayload;
      if (!active) return;
      setAllowedPortals(session.data?.portals ?? []);
      const result = await selectPortal(portalSlug);
      const payload = await result.json() as ActionPayload;
      if (!active) return;
      if (result.ok && payload.data?.redirectTo) { router.replace(payload.data.redirectTo); return; }
      if (payload.error?.code === "MFA_ENROLLMENT_REQUIRED") { router.replace("/auth/two-factor"); return; }
      if (result.ok && payload.data?.selectionRequired) { setChoices(payload.data.choices ?? []); return; }
      setError(payload.error?.message ?? "Your account is not authorized for this portal.");
    })().catch(() => { if (active) setError("We could not finish setting up your workspace. Please try again."); });
    return () => { active = false; };
  }, [portalSlug, router]);

  const chooseWorkspace = async (membershipId: string) => {
    setBusy(true);
    setError("");
    try {
      const response = await selectPortal(portalSlug, membershipId);
      const payload = await response.json() as ActionPayload;
      if (!response.ok || !payload.data?.redirectTo) { setError(payload.error?.message ?? "That workspace is not available to this account."); return; }
      router.replace(payload.data.redirectTo);
    } catch { setError("We could not select that workspace. Please try again."); }
    finally { setBusy(false); }
  };

  return <main className="portal-completion">
    <section className="portal-completion-card">
      <span className="portal-card-icon"><LoaderCircle className={choices.length ? "hidden" : "portal-spinner"} size={18} /></span>
      <p className="landing-kicker">Secure access check</p>
      <h1>{choices.length ? "Choose your workspace" : error ? "Portal access needs attention" : "Confirming your access…"}</h1>
      {choices.length ? <p>Your role is authorized in more than one organization. Select the workspace you want to open.</p> : error ? <p role="alert">{error}</p> : <p>FLOW is checking your assigned role and active memberships.</p>}
      {choices.length ? <div className="portal-choice-list">{choices.map((choice) => <button className="portal-choice" key={choice.membershipId} disabled={busy} onClick={() => void chooseWorkspace(choice.membershipId)}><span><strong>{choice.organizationName}</strong><small>{choice.role.replaceAll("_", " ")}</small></span><ArrowRight size={15} /></button>)}</div> : null}
      {error && allowedPortals.length ? <div className="portal-authorized-list"><strong>Available portals for this account</strong>{allowedPortals.map((portal) => <Link key={portal.slug} href={`/login/${portal.slug}`}>{portal.title} <ArrowRight size={13} /></Link>)}</div> : null}
      {error ? <Link className="portal-return-link" href="/login"><ShieldAlert size={14} /> Back to sign in</Link> : null}
    </section>
  </main>;
}

export function WorkspaceSelector() {
  const router = useRouter();
  const [choices, setChoices] = useState<WorkspaceChoice[]>([]);
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const invitation = new URLSearchParams(window.location.search).get("invitation");
      if (invitation) {
        try {
          const result = await acceptInvitation(invitation);
          if (result.response.ok) { router.replace("/auth/workspaces"); return; }
          if (active) setError(result.payload.error?.message ?? "This invitation could not be accepted. Sign in with the invited email address and try again.");
        } catch { if (active) setError("This invitation could not be accepted. Sign in with the invited email address and try again."); }
      }
      const sessionResponse = await fetch("/api/auth/session", { cache: "no-store" });
      if (!sessionResponse.ok) throw new Error("Sign in to choose a workspace.");
      const payload = await sessionResponse.json() as SessionPayload;
      if (active) {
        setChoices(payload.data?.workspaces ?? []);
        setPlatformAdmin(payload.data?.platformAdmin === true);
      }
    })().catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : "Unable to load workspaces."); }).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [router]);

  const chooseWorkspace = async (choice: WorkspaceChoice) => {
    const portal = getPortalForRole(choice.role as Parameters<typeof getPortalForRole>[0]);
    if (!portal) { setError("This workspace role does not have a portal."); return; }
    setBusy(true);
    setError("");
    try {
      const response = await selectPortal(portal.slug, choice.membershipId);
      const payload = await response.json() as ActionPayload;
      if (!response.ok || !payload.data?.redirectTo) { setError(payload.error?.message ?? "Workspace selection failed."); return; }
      router.replace(payload.data.redirectTo);
    } catch { setError("Workspace selection failed. Please try again."); }
    finally { setBusy(false); }
  };

  const choosePlatformAdmin = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await selectPortal("platform-admin");
      const payload = await response.json() as ActionPayload;
      if (payload.error?.code === "MFA_ENROLLMENT_REQUIRED") { router.replace("/auth/two-factor"); return; }
      if (!response.ok || !payload.data?.redirectTo) { setError(payload.error?.message ?? "Platform access needs verified MFA and an active grant."); return; }
      router.replace(payload.data.redirectTo);
    } catch { setError("Platform access could not be confirmed. Please try again."); }
    finally { setBusy(false); }
  };

  return <main className="portal-completion"><section className="portal-completion-card">
    <p className="landing-kicker">FLOW workspaces</p><h1>Choose an active workspace</h1>
    <p>Only roles and workspaces assigned to your signed-in account are listed.</p>
    {error ? <p role="alert">{error}</p> : null}
    <div className="portal-choice-list">{choices.map((choice) => <button className="portal-choice" key={choice.membershipId} disabled={busy} onClick={() => void chooseWorkspace(choice)}><span><strong>{choice.organizationName}</strong><small>{choice.role.replaceAll("_", " ")}</small></span><ArrowRight size={15} /></button>)}</div>
    {platformAdmin ? <div className="portal-choice-list"><button className="portal-choice" disabled={busy} onClick={() => void choosePlatformAdmin()}><span><strong>Platform Admin</strong><small>Separate platform grant and MFA required</small></span><ArrowRight size={15} /></button></div> : null}
    {!loaded && !error ? <p>Loading assigned access…</p> : null}
    {loaded && !choices.length && !platformAdmin && !error ? <Link className="portal-return-link" href="/onboarding/register-club">Register your organization <ArrowRight size={13} /></Link> : null}
    <Link className="portal-return-link" href="/sign-in">Back to sign in</Link>
  </section></main>;
}
