import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "@/server/errors/AppError";

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createCsrfToken(sessionId: string, secret: string, issuedAt = Date.now()) {
  const payload = `${sessionId}.${issuedAt}`;
  return `${issuedAt}.${createHmac("sha256", secret).update(payload).digest("hex")}`;
}

export function validateCsrfToken(method: string, token: string | null, sessionId: string, secret: string, now = Date.now(), maxAgeMs = 3_600_000) {
  if (!unsafeMethods.has(method.toUpperCase())) return true;
  if (!token) throw new AppError("FORBIDDEN", "A CSRF token is required.");
  const [issuedAtValue, signature] = token.split(".");
  const issuedAt = Number(issuedAtValue);
  if (!Number.isFinite(issuedAt) || now - issuedAt > maxAgeMs || now < issuedAt || !signature) throw new AppError("FORBIDDEN", "The CSRF token has expired.");
  const expected = createHmac("sha256", secret).update(`${sessionId}.${issuedAt}`).digest("hex");
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new AppError("FORBIDDEN", "The CSRF token is invalid.");
  return true;
}

export function validateOrigin(origin: string | null, referer: string | null, expectedOrigin: string) {
  const candidate = origin ?? (referer ? new URL(referer).origin : null);
  if (!candidate || candidate !== expectedOrigin) throw new AppError("FORBIDDEN", "The request origin is not trusted.");
  return true;
}
