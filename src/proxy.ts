import { clerkMiddleware, type ClerkMiddlewareAuth } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";
import { consumeRateLimit, rateLimitRules } from "@/server/rate-limit/rate-limiter";

const publicRoutes = ["/", "/landing(.*)", "/login(.*)", "/signup(.*)", "/forgot-password(.*)", "/verify-email(.*)", "/api", "/api/health", "/api/health/readiness", "/api/webhooks/clerk"];
const isPublicRoute = (pathname: string) => publicRoutes.some((route) => route.endsWith("(.*)") ? new RegExp(`^${route.slice(0, -4)}(?:/.*)?$`).test(pathname) : pathname === route);
const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

function contentSecurityPolicy(nonce: string) {
  const development = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    `style-src 'self'${development ? " 'unsafe-inline'" : ` 'nonce-${nonce}'`}`,
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' https://*.clerk.accounts.dev https://*.clerk.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

function secureResponse(response: NextResponse, request: NextRequest, nonce: string, rate = consumeRateLimit(request.headers.get("x-forwarded-for") ?? "anonymous", rateLimitRules.request)) {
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
  if (process.env.NODE_ENV === "production") response.headers.set("strict-transport-security", "max-age=63072000; includeSubDomains; preload");
  return response;
}

function secureNextResponse(request: NextRequest, rate: ReturnType<typeof consumeRateLimit>) {
  const nonce = btoa(crypto.randomUUID());
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", contentSecurityPolicy(nonce));
  return secureResponse(NextResponse.next({ request: { headers } }), request, nonce, rate);
}

async function clerkProtectedProxy(auth: ClerkMiddlewareAuth, request: NextRequest) {
  const { userId } = await auth();
  const nonce = btoa(crypto.randomUUID());
  
  const isAuthRoute = request.nextUrl.pathname.startsWith("/login") || request.nextUrl.pathname.startsWith("/signup");

  if (userId && isAuthRoute) {
    return secureResponse(NextResponse.redirect(new URL("/dashboard", request.url)), request, nonce);
  }

  if (!isPublicRoute(request.nextUrl.pathname) && !userId) {
    if (request.nextUrl.pathname.startsWith("/api/")) return secureResponse(NextResponse.json({ error: "Unauthenticated" }, { status: 401 }), request, nonce);
    return secureResponse(NextResponse.redirect(new URL(`/login?redirect_url=${encodeURIComponent(request.nextUrl.pathname)}`, request.url)), request, nonce);
  }
  
  const rate = consumeRateLimit(request.headers.get("x-forwarded-for") ?? "anonymous", rateLimitRules.request);
  if (!rate.allowed) return secureResponse(new NextResponse("Too many requests", { status: 429 }), request, nonce, rate);
  return secureNextResponse(request, rate);
}

async function noClerkProxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const rate = consumeRateLimit(request.headers.get("x-forwarded-for") ?? "localhost", rateLimitRules.request);
  if (!rate.allowed) return secureResponse(new NextResponse("Too many requests", { status: 429 }), request, nonce, rate);
  
  const devBypass = process.env.NODE_ENV === "development" && process.env.FLOW_DEV_AUTH === "true";
  const isAuthRoute = request.nextUrl.pathname.startsWith("/login") || request.nextUrl.pathname.startsWith("/signup");

  if (devBypass && isAuthRoute) {
    return secureResponse(NextResponse.redirect(new URL("/dashboard", request.url)), request, nonce, rate);
  }

  if (isPublicRoute(request.nextUrl.pathname) || devBypass) {
    return secureNextResponse(request, rate);
  }
  
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return secureResponse(NextResponse.json({ error: "Authentication is not configured." }, { status: 503 }), request, nonce, rate);
  }
  return secureResponse(NextResponse.redirect(new URL(`/login?redirect_url=${encodeURIComponent(request.nextUrl.pathname)}`, request.url)), request, nonce, rate);
}

export default !clerkConfigured
  ? noClerkProxy
  : clerkMiddleware(clerkProtectedProxy);

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
