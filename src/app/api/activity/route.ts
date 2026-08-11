import { type NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "audit:view" });
    const resourceType = request.nextUrl.searchParams.get("resourceType")?.trim();
    const resourceId = request.nextUrl.searchParams.get("resourceId")?.trim();
    const events = await withDb((db) => delegate(db, "activityEvent").findMany({ where: { organizationId: context.organizationId, ...(resourceType ? { resourceType } : {}), ...(resourceId ? { resourceId } : {}) }, orderBy: { createdAt: "desc" }, take: 200 }));
    return ok(events);
  } catch (error) {
    return fail(error, 400);
  }
}
