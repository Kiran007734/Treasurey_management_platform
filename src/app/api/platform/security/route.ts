import { type NextRequest } from "next/server";
import { z } from "zod";
import { requirePlatformAdmin } from "@/server/api/platform-guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { withAuditedTransaction } from "@/server/audit/audit.service";

const updateSchema = z.object({
  incidentId: z.string().uuid(),
  status: z.enum(["INVESTIGATING", "CONTAINED", "RESOLVED", "CLOSED"]),
  reason: z.string().trim().min(3).max(500),
});

export async function GET(request: NextRequest) {
  try {
    await requirePlatformAdmin(request, "platform:security:manage");
    const status = request.nextUrl.searchParams.get("status") ?? undefined;
    const items = await withDb((db) =>
      delegate(db, "securityIncident").findMany({
        where: status ? { status } : {},
        orderBy: { detectedAt: "desc" },
        take: 100,
        include: { organization: { select: { id: true, name: true, slug: true } } },
      }),
    );
    return ok(items);
  } catch (error) {
    return fail(error, 403);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const context = await requirePlatformAdmin(request, "platform:security:manage", {
      stepUpAction: "security:incident",
    });
    const input = updateSchema.parse(await request.json());
    const existing = (await withDb((db) =>
      delegate(db, "securityIncident").findFirst({
        where: { id: input.incidentId },
        select: { id: true, organizationId: true, status: true },
      }),
    )) as { id: string; organizationId: string; status: string } | null;
    if (!existing)
      return fail({ code: "NOT_FOUND", message: "Security incident was not found." }, 404);
    const allowed = existing.status !== input.status;
    if (!allowed) return fail(new Error("This action is no longer available."), 409);
    const timestamp =
      input.status === "CONTAINED"
        ? { containedAt: new Date() }
        : input.status === "RESOLVED" || input.status === "CLOSED"
          ? { resolvedAt: new Date() }
          : {};
    const { result: incident } = await withAuditedTransaction(
      {
        organizationId: existing.organizationId,
        userId: context.userId,
        role: context.role,
        sessionId: context.sessionId,
      },
      async (db) => {
        const updated = await delegate(db, "securityIncident").update({
          where: { id: existing.id, status: existing.status },
          data: { status: input.status, ...timestamp },
        });
        return {
          result: updated,
          input: {
            resourceType: "SECURITY",
            resourceId: existing.id,
            action: "PLATFORM_SECURITY_INCIDENT_" + input.status,
            ipAddress: request.headers.get("x-forwarded-for") ?? undefined,
            userAgent: request.headers.get("user-agent") ?? undefined,
            metadata: { reason: input.reason, previousStatus: existing.status },
          },
        };
      },
    );
    return ok({ incident });
  } catch (error) {
    return fail(error, 400);
  }
}
