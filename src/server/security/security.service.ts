import { logger } from "@/server/logger/logger";
import type { TenantContext } from "@/server/tenant/context";

export type SecuritySignal = "MULTIPLE_FAILED_LOGINS" | "NEW_COUNTRY_LOGIN" | "PRIVILEGE_ESCALATION" | "EXCESSIVE_EXPORTS" | "MASS_TRANSACTION_CREATION" | "SUSPICIOUS_APPROVAL" | "SESSION_ANOMALY";

export function detectSecuritySignals(input: { failedLogins?: number; countryChanged?: boolean; exportCount?: number; transactionCount?: number; approvalVelocity?: number }) {
  const signals: SecuritySignal[] = [];
  if ((input.failedLogins ?? 0) >= 5) signals.push("MULTIPLE_FAILED_LOGINS");
  if (input.countryChanged) signals.push("NEW_COUNTRY_LOGIN");
  if ((input.exportCount ?? 0) >= 10) signals.push("EXCESSIVE_EXPORTS");
  if ((input.transactionCount ?? 0) >= 100) signals.push("MASS_TRANSACTION_CREATION");
  if ((input.approvalVelocity ?? 0) >= 20) signals.push("SUSPICIOUS_APPROVAL");
  return signals;
}

export function recordSecurityEvent(context: TenantContext | undefined, event: SecuritySignal, metadata: Record<string, unknown> = {}) {
  logger.warn("security.signal", { event, organizationId: context?.organizationId, userId: context?.userId, ...metadata });
  return { event, severity: event === "SESSION_ANOMALY" || event === "PRIVILEGE_ESCALATION" ? "HIGH" : "MEDIUM", createdAt: new Date() };
}
