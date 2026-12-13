import { z } from "zod";
import { randomBytes } from "node:crypto";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
});

export const env = environmentSchema.parse({
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  DIRECT_URL: process.env.DIRECT_URL,
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
});

/**
 * URLs in emails and origin checks must never silently point at localhost in
 * a production process. The local default remains deliberate for development.
 */
export function applicationBaseUrl(
  environment: { NEXT_PUBLIC_APP_URL?: string } = process.env as { NEXT_PUBLIC_APP_URL?: string },
  runtime = process.env.NODE_ENV,
) {
  const configured = environment.NEXT_PUBLIC_APP_URL?.trim();
  if (!configured) {
    if (runtime === "production") throw new Error("NEXT_PUBLIC_APP_URL must be configured in production.");
    return "http://localhost:3000";
  }
  const parsed = z.string().url().safeParse(configured);
  if (!parsed.success) throw new Error("NEXT_PUBLIC_APP_URL must be a valid URL.");
  return configured.replace(/\/+$/, "");
}

/**
 * Better Auth signs sessions and verification tokens with this secret. Local
 * development can boot with an ephemeral process secret; production requests
 * are rejected by the auth route until an explicit value is configured.
 */
export function betterAuthSecret(runtime = process.env.NODE_ENV) {
  const configured = process.env.BETTER_AUTH_SECRET?.trim();
  if (configured) return configured;
  void runtime;
  return randomBytes(32).toString("base64url");
}
