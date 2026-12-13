export type SessionTarget = { id: string; userId: string; status: string };
export type SessionRevocationDecision = "CURRENT" | "NOT_OWNED" | "INACTIVE" | "REVOKE";

export function sessionRevocationDecision(currentSessionId: string, currentUserId: string, target: SessionTarget): SessionRevocationDecision {
  if (target.id === currentSessionId) return "CURRENT";
  if (target.userId !== currentUserId) return "NOT_OWNED";
  if (target.status !== "active") return "INACTIVE";
  return "REVOKE";
}
