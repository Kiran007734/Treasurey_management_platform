"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";

export function TwoFactorWorkspace() {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ uri: string; backupCodes: string[] } | null>(null);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (setup) {
        const result = await authClient.twoFactor.verifyTotp({ code });
        if (result.error || !result.data) throw new Error(result.error?.message ?? "Verification failed.");
        setCode("");
        setSetup(null);
        setComplete(true);
      } else {
        const result = await authClient.twoFactor.enable({ password, issuer: "FLOW Treasury" });
        if (result.error || result.data?.method !== "totp") throw new Error(result.error?.message ?? "Could not prepare the authenticator.");
        setPassword("");
        setSetup({ uri: result.data.totpURI, backupCodes: result.data.backupCodes });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete MFA enrollment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading"><h1>Set up an authenticator</h1></header>
      <section className="workspace-card">
        {complete ? (
          <p role="status">Your authenticator is ready.</p>
        ) : (
          <form className="flow-form" onSubmit={submit}>
            {setup ? (
              <>
                <p>Add FLOW to your authenticator using this setup URI.</p>
                <code>{setup.uri}</code>
                <details>
                  <summary>Save your backup codes before continuing</summary>
                  <p>Keep these single-use codes in a private place so you can sign in if you lose your authenticator.</p>
                  <ul>{setup.backupCodes.map((item) => <li key={item}><code>{item}</code></li>)}</ul>
                </details>
                <label>Six-digit authenticator code
                  <input required inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} />
                </label>
              </>
            ) : (
              <label>Current password
                <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
            )}
            <button className="landing-button primary" disabled={busy} type="submit">
              {busy ? "Please wait…" : setup ? "Verify and enable MFA" : "Generate authenticator setup"}
            </button>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <Link href="/auth/workspaces">Choose a workspace</Link>
      </section>
    </main>
  );
}
