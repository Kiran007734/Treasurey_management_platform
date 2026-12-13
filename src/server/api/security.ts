import type { NextRequest } from "next/server";
import { validateCsrfToken, validateOrigin } from "@/server/csrf/csrf";
import {
  rateLimitRules,
  requireRateLimit,
  type RateLimitRule,
} from "@/server/rate-limit/rate-limiter";
import { applicationBaseUrl } from "@/server/config/env";
import { csrfSigningSecret } from "@/server/security/runtime-secrets";

const isDevBypass = process.env.NODE_ENV === "development" && process.env.FLOW_DEV_AUTH === "true";

export async function protectMutation(
  request: NextRequest,
  sessionId: string,
  bucket: RateLimitRule = rateLimitRules.transactionCreation,
) {
  await requireRateLimit(`${sessionId}:${request.nextUrl.pathname}`, bucket);
  // In dev-bypass mode skip origin + CSRF checks so forms work without a
  // real browser session or CSRF token.  Production always enforces both.
  if (!isDevBypass) {
    validateOrigin(
      request.headers.get("origin"),
      request.headers.get("referer"),
      new URL(applicationBaseUrl()).origin,
    );
    validateCsrfToken(
      request.method,
      request.headers.get("x-csrf-token"),
      sessionId,
      csrfSigningSecret(),
    );
  }
}
