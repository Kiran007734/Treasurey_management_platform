export type ThreatSeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type ThreatSignal = { type: string; severity: ThreatSeverity; score: number; explanation: string; recommendedAction: string };

export function detectThreats(input: { failedMfa?: number; failedLogins?: number; countryChanged?: boolean; deviceCount?: number; exportCount?: number; downloadCount?: number; crossTenantAttempt?: boolean; privilegeEscalation?: boolean }): ThreatSignal[] {
  const signals: ThreatSignal[] = [];
  if ((input.failedMfa ?? 0) >= 5) signals.push({ type: "REPEATED_FAILED_MFA", severity: "CRITICAL", score: 95, explanation: "Repeated MFA failures indicate a likely credential attack.", recommendedAction: "Revoke active sessions and require fresh step-up verification." });
  if ((input.failedLogins ?? 0) >= 5) signals.push({ type: "BRUTE_FORCE", severity: "HIGH", score: 85, explanation: "Login failures exceeded the authentication threshold.", recommendedAction: "Apply account throttling and review the originating IP." });
  if (input.countryChanged) signals.push({ type: "IMPOSSIBLE_TRAVEL", severity: "HIGH", score: 78, explanation: "The current location differs from the recent trusted location.", recommendedAction: "Verify the device and notify the account owner." });
  if ((input.exportCount ?? 0) >= 10 || (input.downloadCount ?? 0) >= 100) signals.push({ type: "MASS_EXPORT", severity: "HIGH", score: 82, explanation: "Export or download volume is outside the normal workspace pattern.", recommendedAction: "Require step-up and review the audit trail." });
  if (input.crossTenantAttempt) signals.push({ type: "TENANT_BOUNDARY_VIOLATION", severity: "CRITICAL", score: 100, explanation: "A request attempted to access another organization.", recommendedAction: "Deny the request, alert security, and preserve evidence." });
  if (input.privilegeEscalation) signals.push({ type: "PRIVILEGE_ESCALATION", severity: "CRITICAL", score: 98, explanation: "A role or permission changed beyond the expected workflow.", recommendedAction: "Freeze the change pending independent review." });
  return signals;
}
