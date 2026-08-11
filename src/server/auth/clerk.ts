import { AppError } from "@/server/errors/AppError";
import type { ClerkIdentity } from "@/server/auth/types";
import { auth, currentUser } from "@clerk/nextjs/server";

export type ClerkSession = { userId: string; sessionId: string; claims?: Record<string, unknown> };

/**
 * Boundary for Clerk. The application never creates passwords or JWTs; Clerk owns identity,
 * sessions, MFA, recovery, and provider webhooks. This adapter keeps the domain independent
 * from Clerk's SDK so API tests can inject a verified session.
 */
export interface ClerkProvider {
  getSession(): Promise<ClerkSession | null>;
  getUser(clerkId: string): Promise<ClerkIdentity>;
}

export function requireClerkSession(session: ClerkSession | null): ClerkSession {
  if (!session?.userId || !session.sessionId) throw new AppError("UNAUTHENTICATED", "A valid Clerk session is required.");
  return session;
}

export function identityFromClerkUser(user: { id: string; primaryEmailAddress?: { emailAddress: string } | null; firstName?: string | null; lastName?: string | null; imageUrl?: string; phoneNumbers?: Array<{ phoneNumber: string }> }): ClerkIdentity {
  const email = user.primaryEmailAddress?.emailAddress;
  if (!email) throw new AppError("UNAUTHENTICATED", "Your Clerk account has no verified email address.");
  return { clerkId: user.id, email, name: [user.firstName, user.lastName].filter(Boolean).join(" ") || email, avatarUrl: user.imageUrl, phone: user.phoneNumbers?.[0]?.phoneNumber };
}

export function createClerkRequestProvider(): ClerkProvider {
  return {
    async getSession() {
      if (process.env.NODE_ENV === "development" && process.env.FLOW_DEV_AUTH === "true") {
        const userId = process.env.FLOW_DEV_CLERK_ID ?? "seed_aditi_sharma";
        return { userId, sessionId: process.env.FLOW_DEV_SESSION_ID ?? `flow-dev:${userId}` };
      }
      const clerkAuth = auth as unknown as () => Promise<{ userId: string | null; sessionId: string | null }>;
      const session = await clerkAuth();
      return session.userId ? { userId: session.userId, sessionId: session.sessionId ?? `clerk:${session.userId}` } : null;
    },
    async getUser(clerkId) {
      if (process.env.NODE_ENV === "development" && process.env.FLOW_DEV_AUTH === "true") {
        return {
          clerkId,
          email: process.env.FLOW_DEV_EMAIL ?? "aditi.sharma@example.com",
          name: process.env.FLOW_DEV_NAME ?? "Aditi Sharma",
        };
      }
      const user = await currentUser();
      if (!user || user.id !== clerkId) throw new AppError("UNAUTHENTICATED", "Clerk user could not be resolved.");
      return identityFromClerkUser(user);
    },
  };
}
