import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { writeAuditLog } from "@/server/audit/audit.service";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

type RouteProps = { params: Promise<{ id: string }> };
const actionInput = z.object({ action: z.enum(["CANCEL", "RETRY"]) });

export async function GET(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "audit:view" });
    const { id } = await params;
    const job = await withDb((db) => delegate(db, "job").findFirst({ where: { id, organizationId: context.organizationId } }));
    if (!job) return fail(new Error("Job not found."), 404);
    return ok(job);
  } catch (error) {
    return fail(error, 400);
  }
}

export async function PATCH(request: NextRequest, { params }: RouteProps) {
  try {
    const context = await requireApiContext(request, { permission: "audit:view" });
    const parsed = actionInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Job action is invalid."), 422);
    const { id } = await params;
    const existing = await withDb((db) => delegate(db, "job").findFirst({ where: { id, organizationId: context.organizationId } })) as { id: string; status: string } | null;
    if (!existing) return fail(new Error("Job not found."), 404);
    if (parsed.data.action === "CANCEL" && !["QUEUED", "RETRYING"].includes(existing.status)) return fail(new Error("Only waiting jobs can be cancelled."), 409);
    if (parsed.data.action === "RETRY" && !["FAILED", "DEAD", "CANCELLED"].includes(existing.status)) return fail(new Error("Only failed or cancelled jobs can be retried."), 409);
    const job = await withDb((db) => delegate(db, "job").update({ where: { id }, data: parsed.data.action === "CANCEL" ? { status: "CANCELLED", completedAt: new Date() } : { status: "QUEUED", availableAt: new Date(), completedAt: null, lastError: null } }));
    await writeAuditLog(context, { resourceType: "SYSTEM", resourceId: id, action: "JOB_" + parsed.data.action });
    return ok(job);
  } catch (error) {
    return fail(error, 400);
  }
}
