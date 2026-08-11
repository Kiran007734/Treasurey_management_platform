import { NextResponse } from "next/server";
import { createClerkRequestProvider, requireClerkSession } from "@/server/auth/clerk";
import { createCsrfToken } from "@/server/csrf/csrf";

export async function GET() {
  try {
    const session = requireClerkSession(await createClerkRequestProvider().getSession());
    return NextResponse.json({ data: { token: createCsrfToken(session.sessionId, process.env.CSRF_SECRET ?? "development-only-csrf-secret") } });
  } catch {
    return NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "A valid session is required for a mutation token." } }, { status: 401 });
  }
}
