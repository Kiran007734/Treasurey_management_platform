import { NextResponse } from "next/server";

export async function GET() {
  let database: "connected" | "unavailable" | "unconfigured" = "unconfigured";
  let databaseLatencyMs: number | undefined;
  let databaseError: string | undefined;

  if (process.env.DATABASE_URL) {
    const start = Date.now();
    try {
      // Dynamic require keeps Prisma off the edge runtime and avoids
      // import-time connection errors when DATABASE_URL is missing.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { PrismaClient } = require("@prisma/client") as {
        PrismaClient: new () => { $queryRaw: (query: TemplateStringsArray) => Promise<unknown>; $disconnect: () => Promise<void> };
      };
      const prisma = new PrismaClient();
      await prisma.$queryRaw`SELECT 1`;
      await prisma.$disconnect();
      databaseLatencyMs = Date.now() - start;
      database = "connected";
    } catch (error) {
      databaseLatencyMs = Date.now() - start;
      database = "unavailable";
      databaseError =
        process.env.NODE_ENV === "development"
          ? String(error instanceof Error ? error.message : error).slice(0, 200)
          : "Database unavailable";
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
          status: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
            ? "clerk"
            : process.env.FLOW_DEV_AUTH === "true"
              ? "dev-bypass"
              : "unconfigured",
        },
        storage: {
          status: process.env.S3_ENDPOINT ? "configured" : "unconfigured",
        },
        email: {
          status: process.env.RESEND_API_KEY ? "configured" : "unconfigured",
        },
      },
    },
    { status: isHealthy || database === "unconfigured" ? 200 : 503 },
  );
}
