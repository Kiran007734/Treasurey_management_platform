import { NextResponse, type NextRequest } from "next/server";
import {
  consumeRateLimit,
  consumeRateLimitAsync,
  rateLimitRules,
  type RateLimitResult,
} from "@/server/rate-limit/rate-limiter";
import { auth } from "@/server/auth/better-auth";

const publicRoutes = [
  "/",
  "/landing(.*)",
  "/privacy",
  "/terms",
  "/login(.*)",
  "/signup(.*)",
  "/sign-in",
  "/sign-up",
  "/registration-approval",
  "/forgot-password(.*)",
  "/reset-password",
  "/auth/challenge",
  "/verify-email(.*)",
  "/api/auth(.*)",
  "/api/jobs/scheduler",
  "/api/jobs/worker",
  "/api/jobs/heartbeat",
  "/api/jobs/operations",
  "/api",
  "/api/health",
  "/api/health/live",
  "/api/health/readiness",
];
const isPublicRoute = (pathname: string) =>
  publicRoutes.some((route) =>
    route.endsWith("(.*)")
      ? new RegExp(`^${route.slice(0, -4)}(?:/.*)?$`).test(pathname)
      : pathname === route,
  );

function contentSecurityPolicy(nonce: string) {
  const development = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

function secureResponse(
  response: NextResponse,
  request: NextRequest,
  nonce: string,
  rate: RateLimitResult,
) {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  response.headers.set("x-request-id", requestId);
  response.headers.set("x-ratelimit-remaining", String(rate.remaining));
  response.headers.set("x-ratelimit-reset", String(rate.resetAt));
  response.headers.set("x-content-type-options", "nosniff");
  response.headers.set("x-frame-options", "DENY");
  response.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  response.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("content-security-policy", contentSecurityPolicy(nonce));
  response.headers.set("cross-origin-resource-policy", "same-origin");
  response.headers.set("cross-origin-opener-policy", "same-origin");
  response.headers.set("cross-origin-embedder-policy", "require-corp");
  if (process.env.NODE_ENV === "production")
    response.headers.set(
      "strict-transport-security",
      "max-age=63072000; includeSubDomains; preload",
    );
  return response;
}

function secureNextResponse(request: NextRequest, rate: RateLimitResult) {
  const nonce = btoa(crypto.randomUUID());
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", contentSecurityPolicy(nonce));
  return secureResponse(NextResponse.next({ request: { headers } }), request, nonce, rate);
}

async function authProtectedProxy(request: NextRequest) {
  // Render only routes the primary port publicly. The private listener
  // forwards a small set of requests with a per-boot proof of origin.
  const path = request.nextUrl.pathname;
  if (process.env.FLOW_RENDER_STAGING === "true" && path !== "/api/health/live" &&
      /^\/api\/(jobs|health)(?:\/|$)/i.test(path)) {
    const proof = process.env.FLOW_PRIVATE_PROOF;
    if (!proof || request.headers.get("x-flow-private-proof") !== proof)
      return new NextResponse(null, {status:404, headers:{"cache-control":"no-store"}});
  }
  if (request.nextUrl.pathname === "/api/health/live") return NextResponse.next();
  let userId: string | undefined;
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    userId = session?.user?.id;
  } catch {
    // Authentication failures fail closed; the route guard supplies the
    // appropriate unauthenticated response without exposing database details.
    userId = undefined;
  }
  const nonce = btoa(crypto.randomUUID());
  const rate = request.nextUrl.pathname.startsWith("/api/health")
    ? consumeRateLimit(
        request.headers.get("x-forwarded-for") ?? "anonymous",
        rateLimitRules.request,
      )
    : await consumeRateLimitAsync(
        request.headers.get("x-forwarded-for") ?? "anonymous",
        rateLimitRules.request,
      );
  if (rate.unavailable)
    return secureResponse(
      new NextResponse("Rate limiting service unavailable", { status: 503 }),
      request,
      nonce,
      rate,
    );
  if (!rate.allowed)
    return secureResponse(
      new NextResponse("Too many requests", { status: 429 }),
      request,
      nonce,
      rate,
    );

  const loginPortalMatch = request.nextUrl.pathname.match(/^\/login\/([a-z-]+)\/?$/);

  if (userId && loginPortalMatch) {
    const continuation = new URL("/auth/continue", request.url);
    return secureResponse(NextResponse.redirect(continuation), request, nonce, rate);
  }

  if (userId && request.nextUrl.pathname.startsWith("/signup")) {
    const continuation = new URL("/auth/workspaces", request.url);
    continuation.search = request.nextUrl.search;
    return secureResponse(NextResponse.redirect(continuation), request, nonce, rate);
  }

  if (!isPublicRoute(request.nextUrl.pathname) && !userId) {
    if (request.nextUrl.pathname.startsWith("/api/"))
      return secureResponse(
        NextResponse.json({ error: "Unauthenticated" }, { status: 401 }),
        request,
        nonce,
        rate,
      );
    return secureResponse(
      NextResponse.redirect(
        new URL(`/sign-in?redirect_url=${encodeURIComponent(request.nextUrl.pathname)}`, request.url),
      ),
      request,
      nonce,
      rate,
    );
  }

  return secureNextResponse(request, rate);
}

export default function proxy(request: NextRequest) {
  return authProtectedProxy(request);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
