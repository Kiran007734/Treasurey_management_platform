import "server-only";

import { headers } from "next/headers";
import { auth } from "@/server/auth/better-auth";
import { getDb } from "@/server/db/client";
import { AppError } from "@/server/errors/AppError";
import type { AuthenticatedIdentity } from "@/server/auth/types";
import { factorVerificationAge } from "@/server/auth/mfa-session";

export type AuthSession = {
  userId: string;
  sessionId: string;
  createdAt: Date;
  mfaConfigured: boolean;
  factorVerificationAge?: [number, number] | null;
  provider?: "better-auth";
};

export interface AuthProvider {
  getSession(): Promise<AuthSession | null>;
  getUser(userId: string): Promise<AuthenticatedIdentity>;
}

export function requireAuthSession(session: AuthSession | null): AuthSession {
  if (!session?.userId || !session.sessionId) throw new AppError("UNAUTHENTICATED", "A valid FLOW session is required.");
  return session;
}

export function createAuthRequestProvider(): AuthProvider {
  return createBetterAuthRequestProvider();
}

function createBetterAuthRequestProvider(): AuthProvider {
  return {
    async getSession() {
      const result = await auth.api.getSession({ headers: await headers() });
      if (!result?.session || !result.user) return null;
      const createdAt = new Date(result.session.createdAt);
      return { userId: result.user.id, sessionId: result.session.id, createdAt, mfaConfigured: Boolean(result.user.twoFactorEnabled), factorVerificationAge: factorVerificationAge({ twoFactorEnabled: Boolean(result.user.twoFactorEnabled), createdAt }), provider: "better-auth" };
    },
    async getUser(userId) {
      const db = getDb() as unknown as { user: { findUnique(args: unknown): Promise<unknown> } };
      const user = await db.user.findUnique({ where: { id: userId } }) as { id: string; email: string; name: string; avatarUrl?: string | null; phone?: string | null; emailVerified: boolean; twoFactorEnabled?: boolean; isActive: boolean; deletedAt?: Date | null } | null;
      if (!user || user.deletedAt || user.isActive === false) throw new AppError("UNAUTHENTICATED", "The FLOW account could not be resolved.");
      if (!user.emailVerified) throw new AppError("UNAUTHENTICATED", "Verify your primary email address before continuing.");
      return { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl ?? undefined, phone: user.phone ?? undefined, emailVerified: user.emailVerified, twoFactorEnabled: Boolean(user.twoFactorEnabled), provider: "better-auth" };
    },
  };
}
