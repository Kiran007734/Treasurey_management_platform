import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { detectThreats } from "@/server/security/threat-detection.service";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const input = z.object({ failedMfa: z.number().int().min(0).max(1_000).optional(), failedLogins: z.number().int().min(0).max(1_000).optional(), countryChanged: z.boolean().optional(), deviceCount: z.number().int().min(0).max(1_000).optional(), exportCount: z.number().int().min(0).max(10_000).optional(), downloadCount: z.number().int().min(0).max(100_000).optional(), crossTenantAttempt: z.boolean().optional(), privilegeEscalation: z.boolean().optional() });

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage", stepUpAction: "security:incident" });
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Threat signal payload is invalid."), 422);
    const signals = detectThreats(parsed.data);
    const incidents = await withDb(async (db) => Promise.all(signals.map(async (signal) => {
      const existing = await delegate(db, "securityIncident").findFirst({ where: { organizationId: context.organizationId, type: signal.type, status: { in: ["OPEN", "INVESTIGATING", "CONTAINED"] } } });
      if (existing) return existing;
      return delegate(db, "securityIncident").create({ data: { organizationId: context.organizationId, type: signal.type, severity: signal.severity, summary: signal.explanation, evidence: { score: signal.score, recommendedAction: signal.recommendedAction, input: parsed.data } } });
    })));
    await writeAuditLog(context, { resourceType: "SECURITY", resourceId: "threat-detection", action: "THREAT_SIGNALS_EVALUATED", metadata: { signalCount: signals.length } });
    return ok({ signals, incidents }, { status: signals.length ? 201 : 200 });
  } catch (error) {
    return fail(error, 400);
  }
}
