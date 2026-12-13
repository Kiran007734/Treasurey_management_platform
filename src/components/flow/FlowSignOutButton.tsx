"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { authClient } from "@/lib/auth-client";

export function FlowSignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  async function handleSignOut() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await authClient.signOut();
      if (result.error) throw Error();
      router.replace("/login");
      router.refresh();
    } catch {
      setBusy(false);
      setError("Sign out could not be completed. Please try again.");
    }
  }
  return (
    <>
      <button
        className="flow-signout"
        type="button"
        onClick={() => void handleSignOut()}
        disabled={busy}
        aria-label="Sign out"
        title="Sign out"
      >
        <LogOut size={14} />
        <span>{busy ? "Signing out…" : "Sign out"}</span>
      </button>
      {error ? (
        <span className="flow-signout-error" role="alert">
          {error}
        </span>
      ) : null}
    </>
  );
}
