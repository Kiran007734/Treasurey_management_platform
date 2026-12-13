"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import type { LoginPortalSlug } from "@/server/auth/portals";

export function FactorChallenge({ portal,mailbox=false }: { mailbox?:boolean; portal?: LoginPortalSlug }) {
  const router = useRouter();
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const input = { code: code.trim() };
      const result = backup
        ? await authClient.twoFactor.verifyBackupCode(input)
        : mailbox ? await authClient.twoFactor.verifyOtp(input) : await authClient.twoFactor.verifyTotp(input);
      if (result.error || !result.data) {
        setError("Verification failed. Check the code or start sign-in again.");
        return;
      }
      router.replace("/auth/continue");
    } catch {
      setError("FLOW could not verify the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card-wrap">
        <div className="auth-card">
          <h1>Verify your sign-in</h1>
          {mailbox && <p>Open the <a href="http://localhost:8025" target="_blank" rel="noreferrer">FLOW local inbox</a> and find ?Your FLOW test sign-in code? addressed to your test account.</p>}
          <form className="flow-form" onSubmit={verify}>
            <label>
              {backup ? "Backup code" : mailbox ? "Six-digit mailbox code" : "Six-digit authenticator code"}
              <input
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="one-time-code"
                inputMode={backup ? "text" : "numeric"}
                pattern={backup ? undefined : "[0-9]{6}"}
              />
            </label>
            <button className="landing-button primary" disabled={busy} type="submit">
              {busy ? "Verifying…" : "Verify code"}
            </button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="auth-links">
            {!mailbox && <button type="button" disabled={busy} onClick={() => {
              setBackup(!backup);
              setCode("");
              setError("");
            }}>
              {backup ? "Use an authenticator code" : "Use a backup code"}
            </button>}
            <Link href={portal ? `/login/${portal}` : "/login"}>Start sign-in again</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
