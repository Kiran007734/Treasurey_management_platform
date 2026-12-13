import { NextResponse } from "next/server";
import { createAuthRequestProvider, requireAuthSession } from "@/server/auth/provider";
import { createCsrfToken } from "@/server/csrf/csrf";
import { csrfSigningSecret } from "@/server/security/runtime-secrets";

export async function GET() {
  try {
    const session = requireAuthSession(await createAuthRequestProvider().getSession());
    return NextResponse.json({ data: { token: createCsrfToken(session.sessionId, csrfSigningSecret()) } });
  } catch {
    return NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "A valid session is required for a mutation token." } }, { status: 401 });
  }
}
