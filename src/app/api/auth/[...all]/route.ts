import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth/better-auth";
import { isAuthConfigured } from "@/server/auth/config";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const handler = toNextJsHandler(auth);
function activeHandler(request: Request, method: "GET" | "POST") {
  if (!isAuthConfigured()) return NextResponse.json({ error: { code: "AUTH_NOT_CONFIGURED", message: "Authentication is not configured for this environment." } }, { status: 503 });
  return method === "GET" ? handler.GET(request) : handler.POST(request);
}
export const GET = (request: Request) => activeHandler(request, "GET");
export const POST = (request: Request) => activeHandler(request, "POST");
