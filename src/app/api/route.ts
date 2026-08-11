import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    status: "ok",
    service: "flow-api",
    health: "/api/health",
    readiness: "/api/health/readiness",
    documentation: "/landing/documentation",
  });
}
