import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const incidentInput = z.object({ type: z.string().trim().min(2).max(80), severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]), summary: z.string().trim().min(5).max(1000), evidence: z.record(z.string(), z.unknown()).optional() });
const updateInput = z.object({ status: z.enum(["OPEN", "INVESTIGATING", "CONTAINED", "RESOLVED", "CLOSED"]) });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { anyPermissions: ["security:manage", "security:view"] });
    return ok(await withDb((db) => delegate(db, "securityIncident").findMany({ where: { organizationId: context.organizationId }, orderBy: { detectedAt: "desc" }, take: 100 })));
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage", stepUpAction: "security:incident" });
    const parsed = incidentInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Security incident is invalid."), 422);
    const incident = await withDb((db) => delegate(db, "securityIncident").create({ data: { organizationId: context.organizationId, ...parsed.data, status: "OPEN" } }));
    await writeAuditLog(context, { resourceType: "SECURITY", resourceId: (incident as { id: string }).id, action: "SECURITY_INCIDENT_CREATED", metadata: { severity: parsed.data.severity, type: parsed.data.type } });
    return ok(incident, { status: 201 });
  } catch (error) { return fail(error, 400); }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "security:manage", stepUpAction: "security:incident" });
    const id = request.nextUrl.searchParams.get("id");
    const parsed = updateInput.safeParse(await request.json());
    if (!id || !parsed.success) return fail(new Error("Incident update is invalid."), 422);
    const existing = await withDb((db) => delegate(db, "securityIncident").findFirst({ where: { id, organizationId: context.organizationId } }));
    if (!existing) return fail(new Error("Security incident not found."), 404);
    const timestampData = parsed.data.status === "CONTAINED" ? { containedAt: new Date() } : parsed.data.status === "RESOLVED" || parsed.data.status === "CLOSED" ? { resolvedAt: new Date() } : {};
    const updated = await withDb((db) => delegate(db, "securityIncident").update({ where: { id }, data: { status: parsed.data.status, ...timestampData } }));
    await writeAuditLog(context, { resourceType: "SECURITY", resourceId: id, action: "SECURITY_INCIDENT_" + parsed.data.status });
    return ok(updated);
  } catch (error) { return fail(error, 400); }
}
