import { type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/server/api/guard";
import { fail, ok } from "@/server/api/response";
import { withDb } from "@/server/db/client";
import { delegate } from "@/server/db/delegate";

const accountInput = z.object({
  name: z.string().trim().min(2).max(120),
  accountType: z.enum(["BANK_ACCOUNT", "CASH", "WALLET", "OTHER"]).default("BANK_ACCOUNT"),
  bankName: z.string().trim().max(120).optional(),
  accountNumberMasked: z.string().trim().max(40).optional(),
  ifscMasked: z.string().trim().max(40).optional(),
  currency: z.string().trim().length(3).toUpperCase().default("INR"),
});

export async function GET(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:view" });
    return ok(await withDb((db) => delegate(db, "treasuryAccount").findMany({ where: { organizationId: context.organizationId, isActive: true }, orderBy: [{ isPrimary: "desc" }, { name: "asc" }], select: { id: true, name: true, accountType: true, currency: true, isPrimary: true, openingBalance: true } })));
  } catch (error) {
    return fail(error, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requireApiContext(request, { permission: "transactions:create" });
    const parsed = accountInput.safeParse(await request.json());
    if (!parsed.success) return fail(new Error("Treasury account details are invalid."), 422);
    return ok(await withDb((db) => delegate(db, "treasuryAccount").create({ data: { organizationId: context.organizationId, ...parsed.data } })), { status: 201 });
  } catch (error) {
    return fail(error, 400);
  }
}
