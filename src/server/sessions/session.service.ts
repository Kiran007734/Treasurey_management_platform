import { AppError } from "@/server/errors/AppError";

export type SessionPolicy = { idleTimeoutMs: number; absoluteTimeoutMs: number };
export const defaultSessionPolicy: SessionPolicy = { idleTimeoutMs: 15 * 60_000, absoluteTimeoutMs: 12 * 60 * 60_000 };

export function assertSessionFresh(session: { createdAt: Date; lastActiveAt: Date; revokedAt?: Date | null }, policy = defaultSessionPolicy, now = new Date()) {
  if (session.revokedAt) throw new AppError("UNAUTHENTICATED", "This session has been revoked.");
  const nowMs = now.getTime();
  if (nowMs - session.createdAt.getTime() > policy.absoluteTimeoutMs || nowMs - session.lastActiveAt.getTime() > policy.idleTimeoutMs) throw new AppError("UNAUTHENTICATED", "Your session has expired. Please sign in again.");
  return true;
}

export function shouldRotateSession(createdAt: Date, now = new Date(), rotateAfterMs = 60 * 60_000) {
  return now.getTime() - createdAt.getTime() >= rotateAfterMs;
}
