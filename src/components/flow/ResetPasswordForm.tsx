"use client";

import styles from "./StudentAuth.module.css";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function ResetPasswordForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) throw new Error(result.error.message ?? "Password reset failed.");
      setMessage("Your password was changed. You can sign in now.");
      setTimeout(() => router.push("/sign-in"), 1200);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Password reset failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={styles.screen}>
      <section className={styles.card}>
        <Link className={styles.brand} href="/">
          FLOW
        </Link>
        <h1>Choose a new password</h1>
        <p className="auth-description">Use a unique password with at least 12 characters.</p>
        <form className="flow-form" onSubmit={(event) => void submit(event)}>
          <label>
            New password
            <input
              required
              minLength={12}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirm password
            <input
              required
              minLength={12}
              type="password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
            />
          </label>
          <button className={styles.primary} disabled={busy || !token} type="submit">
            {busy ? "Saving�" : "Set password"}
          </button>
        </form>
        {!token ? <p className="form-error">This reset link is missing or expired.</p> : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        {message ? (
          <p className="form-note" role="status">
            {message}
          </p>
        ) : null}
        <Link href="/sign-in">Back to sign in</Link>
      </section>
    </main>
  );
}
