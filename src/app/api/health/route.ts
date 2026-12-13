import type { PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db/client";
import { NextResponse } from "next/server";
import { emailTransportConfigured } from "@/server/notifications/email-transport";
import { isAuthConfigured } from "@/server/auth/config";

export async function GET() {
  let database: "connected" | "unavailable" | "unconfigured" = "unconfigured";
  let databaseLatencyMs: number | undefined;
  let databaseError: string | undefined;

  if (process.env.DATABASE_URL) {
    const start = Date.now();
    try {
      const prisma = getDb() as unknown as PrismaClient;
      await prisma.$queryRaw`SELECT 1`;
      databaseLatencyMs = Date.now() - start;
      database = "connected";
    } catch {
      databaseLatencyMs = Date.now() - start;
      database = "unavailable";
      // Prisma connection errors can contain the full database URL. Keep health
      // output useful without echoing credentials into a browser response.
      databaseError = "Database unavailable";
    }
  }

  const isHealthy = database === "connected";

  return NextResponse.json(
    {
      status: isHealthy ? "ok" : database === "unconfigured" ? "degraded" : "error",
      service: "flow-web",
      version: process.env.npm_package_version ?? "0.1.0",
      environment: process.env.NODE_ENV ?? "unknown",
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          status: database,
          latencyMs: databaseLatencyMs,
          ...(databaseError ? { error: databaseError } : {}),
        },
        auth: {
          status: isAuthConfigured() ? "better-auth" : "unconfigured",
        },
        storage: {
          status: process.env.S3_ENDPOINT ? "configured" : "unconfigured",
        },
        email: {
          status: emailTransportConfigured() ? "configured" : "unconfigured",
        },
      },
    },
    { status: isHealthy || database === "unconfigured" ? 200 : 503 },
  );
}
