import { cache } from "react";
import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { resolveSessionContext } from "./auth.service";
import { createAuthRequestProvider } from "./provider";
import { AppError } from "@/server/errors/AppError";
import { hasPermission } from "@/server/permissions/rbac";

// React cache is scoped to this render. Never share a membership across requests.
export const dashboardContext = cache(async () => {
  const provider = createAuthRequestProvider();
  if (!(await provider.getSession())) redirect("/login");
  try {
    return await resolveSessionContext(
      provider,
      (await cookies()).get("flow_active_membership")?.value,
    );
  } catch (error) {
    if (error instanceof AppError) {
      if (error.code === "MFA_ENROLLMENT_REQUIRED") redirect("/auth/two-factor");
      if (error.code === "WORKSPACE_SELECTION_REQUIRED") redirect("/auth/workspaces");
      if (error.code === "FORBIDDEN") redirect("/onboarding/register-club");
    }
    throw error;
  }
});
export const pageRules = {
  accounting: "reports:view transactions:view",
  reports: "reports:view",
  ai: "reports:view",
  approvals: "transactions:view",
  audit: "audit:view",
  budgets: "transactions:view",
  "budgets/new": "budgets:create",
  transactions: "transactions:view",
  "transactions/new": "transactions:create",
  events: "events:view",
  "events/new": "events:manage",
  members: "transactions:view",
  "members/invite": "members:invite",
  sponsorships: "transactions:view",
  "sponsorships/new": "sponsorships:manage",
  security: "security:view",
  "security/sessions": "session",
  settings: "settings:update",
  dues: "transactions:view|transactions:view:own",
  reimbursements: "reimbursements:approve|reimbursements:view:own",
  "reimbursements/new": "reimbursements:create",
  profile: "session",
  documents: "documents:view|documents:view:own",
  "": "notifications:view",
} as const;
export async function requirePage(key: keyof typeof pageRules) {
  const ctx = await dashboardContext();
  if (key === "dues" && ctx.role === "SECRETARY") notFound();
  if (
    !pageRules[key]
      .split(" ")
      .every((group) => group === "session" || group.split("|").some((p) => hasPermission(ctx, p)))
  )
    notFound();
  return ctx;
}
