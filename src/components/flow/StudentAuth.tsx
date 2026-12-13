"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import styles from "./StudentAuth.module.css";

type Mode = "signup" | "signin" | "personal" | "approval" | "forgot";
const titles = {
  signup: "Create your account",
  signin: "Sign in to FLOW",
  personal: "Verify your email",
  approval: "Confirm registration approval",
  forgot: "Reset your password",
};
export function StudentAuth({
  mode,
  invitation,
  portal,
  deliveryFailed,
}: {
  deliveryFailed?: boolean;
  mode: Mode;
  invitation?: string;
  portal?: string;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState(
    deliveryFailed ? "Email delivery failed. Request another code after one minute." : "",
  );
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const verification = mode === "personal" || mode === "approval";
  const invite = invitation ? "?invitation=" + encodeURIComponent(invitation) : "";
  const destination = invite ? "/auth/workspaces" + invite : "/auth/continue";
  async function registration(data: Record<string, string>) {
    const r = await fetch("/api/auth/registration", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    const value = await r.json();
    if (!r.ok) throw new Error(value.message || "Registration could not be completed. Try again.");
    if (value.deliveryFailed) {
      setError("Email delivery failed. Request another code after one minute.");
    }
    if (value.stage === "complete") router.replace(destination);
    else if (value.stage !== mode)
      router.push(
        (value.stage === "personal" ? "/verify-email" : "/registration-approval") +
          invite +
          (value.deliveryFailed ? (invite ? "&" : "?") + "delivery=failed" : ""),
      );
    else if (!value.deliveryFailed) setNotice("A new code was sent. Use the most recent email.");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (mode === "signup") {
        if (password !== form.get("confirmation")) throw new Error("The passwords must match.");
        await registration({
          action: "start",
          name: String(form.get("name")).trim(),
          email,
          password,
        });
      } else if (verification) {
        await registration({ action: "verify", stage: mode, code: String(form.get("code")) });
      } else if (mode === "forgot") {
        const result = await authClient.requestPasswordReset({
          email,
          redirectTo: "/reset-password",
        });
        if (result.error) throw new Error("Unable to request a reset. Try again later.");
        setNotice("If this address has an account, check your inbox for a reset link.");
      } else {
        const result = await authClient.signIn.email({
          email,
          password,
          rememberMe: form.has("remember"),
          callbackURL: destination,
        });
        if (result.error)
          throw new Error(
            result.error.code === "EMAIL_NOT_VERIFIED"
              ? "Check your inbox to verify your existing account."
              : "Sign-in failed. Check your email and password or try again later.",
          );
        if(result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect &&
          email.toLowerCase().endsWith("@flow.localhost.invalid") && window.location.origin === "http://localhost:3000"){
          const sent=await authClient.twoFactor.sendOtp({});
          if(!sent.error){router.replace("/auth/challenge?method=mailbox");return;}
        }
        router.replace(
          result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect
            ? "/auth/challenge" + (portal ? "?portal=" + encodeURIComponent(portal) : "")
            : destination,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const strength =
    password.length < 12
      ? "Use at least 12 characters"
      : password.length >= 16 && new Set(password).size >= 8
        ? "Strong length and variety"
        : "Minimum length met. Add more words or characters for strength.";
  return (
    <main className={styles.screen}>
      <section className={styles.card}>
        <Link prefetch={false} className={styles.brand} href="/">
          FLOW
        </Link>
        {verification && <small>Registration � Step {mode === "personal" ? "1" : "2"} of 2</small>}
        <h1>{titles[mode]}</h1>
        {verification && (
          <p>
            {mode === "personal"
              ? "Enter the six-digit code sent to your email."
              : "Ask the registration approver for the code sent to their inbox."}{" "}
            Each code is valid for five minutes.
          </p>
        )}
        <form onSubmit={submit}>
          {mode === "signup" && (
            <label>
              Full name
              <input name="name" required minLength={2} maxLength={100} autoComplete="name" />
            </label>
          )}
          {!verification && (
            <label>
              Email
              <input name="email" type="email" required maxLength={254} autoComplete="email" />
            </label>
          )}
          {(mode === "signup" || mode === "signin") && (
            <>
              <label>
                Password
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  required
                  minLength={mode === "signup" ? 12 : 1}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                />
              </label>
              <button
                className={styles.text}
                type="button"
                aria-pressed={show}
                onClick={() => setShow(!show)}
              >
                {show ? "Hide password" : "Show password"}
              </button>
            </>
          )}
          {mode === "signup" && (
            <>
              <small aria-live="polite">{strength}</small>
              <label>
                Confirm password
                <input
                  name="confirmation"
                  type={show ? "text" : "password"}
                  required
                  autoComplete="new-password"
                />
              </label>
            </>
          )}
          {mode === "signin" && (
            <div className={styles.row}>
              <label>
                <input type="checkbox" name="remember" /> Remember me
              </label>
              <Link prefetch={false} href="/forgot-password">Forgot password?</Link>
            </div>
          )}
          {verification && (
            <label>
              Six-digit code
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          <button className={styles.primary} disabled={busy}>
            {busy
              ? "Please wait..."
              : verification
                ? "Verify code"
                : mode === "signup"
                  ? "Create account"
                  : mode === "forgot"
                    ? "Email reset link"
                    : "Sign in"}
          </button>
        </form>
        {verification && (
          <button
            className={styles.text}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              setNotice("");
              try {
                await registration({ action: "resend", stage: mode });
              } catch (e) {
                setError(e instanceof Error ? e.message : "Try again later.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Send another code
          </button>
        )}
        <Link prefetch={false} href={mode === "signin" ? "/sign-up" + invite : "/sign-in" + invite}>
          {mode === "signin" ? "Create an account" : "Back to sign in"}
        </Link>
      </section>
    </main>
  );
}
