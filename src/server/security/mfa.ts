import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "@/server/errors/AppError";
import type { TenantContext } from "@/server/tenant/context";

export const mfaRequiredRoles = new Set(["PLATFORM_ADMIN", "TREASURER", "PRESIDENT", "FACULTY_COORDINATOR"]);
export const stepUpActions = new Set(["reports:export", "accounts:view-sensitive", "approval-policy:update", "roles:assign", "transactions:reverse", "organizations:suspend", "security:integrity", "security:incident", "integration:connect", "webhook:create"]);

export function requireMfaForRole(context: Pick<TenantContext, "role" | "mfaEnabled">) {
  if (mfaRequiredRoles.has(context.role) && !context.mfaEnabled) throw new AppError("FORBIDDEN", "MFA is required for this role before continuing.");
}

export function requireStepUp(context: Pick<TenantContext, "role" | "mfaEnabled" | "stepUpVerifiedAt">, action: string) {
  requireMfaForRole(context);
  if (stepUpActions.has(action) && !context.stepUpVerifiedAt) throw new AppError("REVERIFICATION_REQUIRED", "Verify your identity again before this sensitive action.");
}

export function createStepUpToken(sessionId: string, secret: string, issuedAt = Date.now()) {
  const payload = `${sessionId}.${issuedAt}`;
  return `${issuedAt}.${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

export function verifyStepUpToken(token: string, sessionId: string, secret: string, maxAgeMs = 300_000, now = Date.now()) {
  const [issuedAtValue, signature] = token.split(".");
  const issuedAt = Number(issuedAtValue);
  if (!Number.isFinite(issuedAt) || !signature || now - issuedAt > maxAgeMs || now < issuedAt) throw new AppError("FORBIDDEN", "Step-up authentication has expired.");
  const expected = createHmac("sha256", secret).update(`${sessionId}.${issuedAt}`).digest("hex");
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new AppError("FORBIDDEN", "Step-up authentication is invalid.");
  return new Date(issuedAt);
}
