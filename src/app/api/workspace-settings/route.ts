import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { getDb, type PrismaClientLike } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";
import { AppError } from "@/server/errors/AppError";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import type { SessionContext } from "@/server/auth/types";

const phone = z
  .string()
  .trim()
  .max(24)
  .refine(
    (s) => !s || (/^[+]?[0-9 ().-]+$/.test(s) && /^[0-9]{7,15}$/.test(s.replace(/\D/g, ""))),
    "Enter a phone number with 7 to 15 digits.",
  )
  .transform((s) => s || null).nullable();
const name = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .regex(/^[^\r\n\t]+$/);
const profile = z.object({ name, phone }).strict();
const club = z
  .object({
    name,
    contactEmail: z.string().trim().email().max(254),
    contactPhone: phone,
    description: z
      .string()
      .trim()
      .max(800)
      .transform((s) => s || null).nullable(),
  })
  .strict();
const revision = z
  .object({
    updatedAt: z.string().datetime(),
    membershipId: z.string().uuid(),
    values: z.unknown(),
  })
  .strict();
function scope(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind");
  if (kind !== "profile" && kind !== "club")
    throw new AppError("VALIDATION", "Unknown settings page.");
  return kind === "club";
}
async function current(db: PrismaClientLike, ctx: SessionContext, org: boolean) {
  const row = (await delegate(db, org ? "organization" : "user").findFirst({
    where: org
      ? { id: ctx.organizationId, deletedAt: null }
      : { id: ctx.userId, isActive: true, deletedAt: null },
    select: org
      ? { name: true, contactEmail: true, contactPhone: true, description: true, updatedAt: true }
      : { name: true, phone: true, updatedAt: true },
  })) as { updatedAt: Date; [key: string]: unknown } | null;
  if (!row) throw new AppError("NOT_FOUND", "Settings unavailable.");
  const { updatedAt, ...values } = row;
  return { values, updatedAt, membershipId: ctx.membershipId };
}
const headers = { "cache-control": "private, no-store" };
export async function GET(request: NextRequest) {
  try {
    const org = scope(request),
      ctx = await requireApiContext(request, org ? { permission: "settings:update" } : {});
    return ok(await current(getDb(), ctx, org), { headers });
  } catch (e) {
    return fail(e);
  }
}
export async function PATCH(request: NextRequest) {
  try {
    const org = scope(request),
      ctx = await requireApiContext(request, org ? { permission: "settings:update" } : {});
    const version = revision.safeParse(await request.json());
    if (!version.success)
      throw new AppError("VALIDATION", "Reload the settings page and try again.");
    if (version.data.membershipId !== ctx.membershipId)
      throw new AppError("CONFLICT", "Workspace changed. Reload before editing.");
    const parsed = (org ? club : profile).safeParse(version.data.values);
    if (!parsed.success)
      throw new AppError("VALIDATION", "Check the name, contact details and field lengths.");
    const id = org ? ctx.organizationId : ctx.userId;
    const { result } = await withAuditedTransaction(ctx, async (db) => {
      const before = await current(db, ctx, org);
      const changed = Object.entries(parsed.data)
        .filter(([key, v]) => before.values[key] !== v)
        .map(([k]) => k);
      const stale = () =>
        new AppError("CONFLICT", "Settings changed. Reload and review the latest values.");
      if (before.updatedAt.toISOString() !== version.data.updatedAt) throw stale();
      if (!changed.length) throw new AppError("VALIDATION", "No changes to save.");
      const write = await delegate(db, org ? "organization" : "user").updateMany!({
        where: {
          id,
          updatedAt: before.updatedAt,
          deletedAt: null,
          ...(org ? {} : { isActive: true }),
        },
        data: {
          ...parsed.data,
          updatedAt: new Date(Math.max(Date.now(), before.updatedAt.getTime() + 1)),
        },
      });
      if (write.count !== 1) throw stale();
      return {
        result: await current(db, ctx, org),
        input: {
          resourceType: org ? "ORGANIZATION" : "MEMBER",
          resourceId: id,
          action: org ? "CLUB_DETAILS_UPDATED" : "PROFILE_DETAILS_UPDATED",
          metadata: { fields: changed },
        },
      };
    });
    return ok(result, { headers });
  } catch (e) {
    return fail(e);
  }
}
