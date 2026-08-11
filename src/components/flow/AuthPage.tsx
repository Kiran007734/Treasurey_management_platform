"use client";

import { SignIn, SignUp } from "@clerk/nextjs";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";

type AuthMode = "signIn" | "signUp";

export function AuthPage({ title, description, clerkConfigured, mode }: { title: string; description: string; clerkConfigured: boolean; mode: AuthMode }) {
  return (
    <main className="auth-shell">
      <section className="auth-story">
        <Link className="landing-brand" href="/"><span>F</span>FLOW</Link>
        <div className="auth-story-copy"><p className="landing-kicker">Secure Access</p><h1>Welcome<br /><em>back.</em></h1><p>Log in to access your organization's treasury, approvals, and financial reports.</p></div>
        <div className="auth-story-list"><span>✓ MFA protected</span><span>✓ Role-based access</span><span>✓ Encrypted financial data</span><span>✓ Immutable audit trail</span></div>
        <div className="auth-story-footer"><LockKeyhole size={13} /> Identity, sessions, and MFA are protected by Clerk.</div>
      </section>
      <section className="auth-card-wrap">
        <Link className="auth-back" href="/"><ArrowLeft size={14} /> Back to FLOW</Link>
        <div className="auth-card">
          <p className="landing-kicker">Secure access</p>
          <h2>{title}</h2>
          <p className="auth-description">{description}</p>
          {clerkConfigured ? <div className="clerk-auth-widget">{mode === "signUp" ? <SignUp routing="path" path="/signup" signInUrl="/login" /> : <SignIn routing="path" path="/login" signUpUrl="/signup" />}</div> : <div className="auth-configuration-state"><strong>Authentication is not configured.</strong><span>Add the Clerk publishable and secret keys from <code>.env.example</code>, then restart the development server.</span><Link className="landing-button primary" href="/landing/documentation">Open setup documentation</Link></div>}
        </div>
      </section>
    </main>
  );
}
