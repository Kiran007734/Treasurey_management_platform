import type { NextRequest } from "next/server";
import { validateCsrfToken, validateOrigin } from "@/server/csrf/csrf";
import { rateLimitRules, requireRateLimit } from "@/server/rate-limit/rate-limiter";
import { env } from "@/server/config/env";

const isDevBypass =
  process.env.NODE_ENV === "development" && process.env.FLOW_DEV_AUTH === "true";

export function protectMutation(
  request: NextRequest,
  sessionId: string,
  bucket = rateLimitRules.transactionCreation,
) {
  requireRateLimit(`${sessionId}:${request.nextUrl.pathname}`, bucket);
  // In dev-bypass mode skip origin + CSRF checks so forms work without a
  // real browser session or CSRF token.  Production always enforces both.
  if (!isDevBypass) {
    validateOrigin(
      request.headers.get("origin"),
      request.headers.get("referer"),
      new URL(env.NEXT_PUBLIC_APP_URL).origin,
    );
    validateCsrfToken(
      request.method,
      request.headers.get("x-csrf-token"),
      sessionId,
      process.env.CSRF_SECRET ?? "development-only-csrf-secret",
    );
  }
}
