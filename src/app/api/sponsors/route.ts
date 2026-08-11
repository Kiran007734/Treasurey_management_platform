import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { writeAuditLog } from "@/server/audit/audit.service";

const sponsorInput = z.object({ name: z.string().trim().min(2).max(160), company: z.string().trim().max(160).optional(), contactPerson: z.string().trim().max(120).optional(), email: z.string().trim().email().optional(), website: z.string().url().optional() });

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    return ok(await withDb((db) => delegate(db, "sponsor").findMany({ where: { organizationId: context.organizationId, deletedAt: null }, orderBy: { name: "asc" }, take: 200, select: { id: true, name: true, company: true, email: true } })));
  } catch (error) { return fail(error, 400); }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "sponsorships:manage" });
    const parsed = sponsorInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Sponsor details are invalid."), 422);
    const sponsor = await withDb((db) => delegate(db, "sponsor").create({ data: { organizationId: context.organizationId, ...parsed.data } }));
    await writeAuditLog(context, { resourceType: "SPONSORSHIP", resourceId: (sponsor as { id: string }).id, action: "SPONSOR_CREATED", metadata: { name: parsed.data.name } });
    return ok(sponsor, { status: 201 });
  } catch (error) { return fail(error, 400); }
}
