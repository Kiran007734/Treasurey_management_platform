import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/flow/ResetPasswordForm";

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="auth-shell"><section className="auth-card-wrap"><div className="auth-card">Loading secure reset form…</div></section></main>}><ResetPasswordForm /></Suspense>;
}
