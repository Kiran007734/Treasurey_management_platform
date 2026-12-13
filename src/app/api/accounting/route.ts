import { AppError } from "@/server/errors/AppError";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { requireApiContext } from "@/server/api/guard";
import { hasPermission, requirePermission } from "@/server/permissions/rbac";
import { fail, ok } from "@/server/api/response";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import { books, lockBooks, opening, resolveAccount } from "@/server/accounting/posting";
import { normal, invalid, purposes } from "@/server/accounting/rules";
import { readBooks } from "@/server/accounting/reports";

const date = z.string().date();
const uuid = z.string().uuid();
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("TREASURY"),
    name: z.string().trim().min(2).max(100),
    accountType: z.enum(["BANK_ACCOUNT", "CASH", "WALLET"]),
  }),
  z.object({
    action: z.literal("OPENING"),
    bank: uuid,
    amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
    reason: z.string().trim().min(8).max(500),
    date,
  }),
  z.object({
    action: z.literal("CREATE"),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_]{1,24}$/),
    name: z.string().trim().min(2).max(100),
    classification: z.enum(["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"]),
    parentId: uuid.optional(),
  }),
  z.object({ action: z.literal("MAP"), purpose: z.string(), id: uuid }),
  z.object({ action: z.literal("ACTIVE"), id: uuid, active: z.boolean() }),
]);
export async function GET(request: NextRequest) {
  try {
    const ctx = await requireApiContext(request, { permission: "reports:view" });
    requirePermission(ctx, "transactions:view");
    const q = request.nextUrl.searchParams;
    const from = date.optional().parse(q.get("from") || undefined),
      to = date.optional().parse(q.get("to") || undefined);
    if (from && to && from > to) invalid("Choose a valid period.");
    if (q.has("organizationId") && q.get("organizationId") !== ctx.organizationId)
      throw new AppError("TENANT_MISMATCH", "Select an authorized workspace.");
    const result = await readBooks(ctx.organizationId, from, to);
    const register = result.register.map((j) => ({
      ...j,
      returnEvidence: j.returnOf && hasPermission(ctx,"audit:view") ? (j.metadata as {evidence?:string})?.evidence : undefined,
      returnModes: j.returnModes.filter(m=>m!=="REPAYMENT" || hasPermission(ctx,"reimbursements:approve")),
      metadata: undefined,
      digest: undefined,
      createdBy: undefined,
      approvedBy: undefined,
    }));
    return ok(
      {
        ...result,
        register,
        audit: hasPermission(ctx, "audit:view") ? result.audit : undefined,
        organization: ctx.organizationName,
        manage: hasPermission(ctx, "transactions:reconcile"),
        reverse: hasPermission(ctx, "transactions:reverse"),
        create: hasPermission(ctx, "transactions:create"),
        purposes: Object.keys(purposes),
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (e) {
    return fail(e, 400);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireApiContext(request, { permission: "transactions:reconcile" });
    const organizationId = ctx.organizationId;
    const input = command.parse(await request.json());
    const { result } = await withAuditedTransaction(ctx, async (client) => {
      const db = books(client);
      await lockBooks(db, organizationId);
      let id: string;
      if (input.action === "TREASURY") {
        requirePermission(ctx, "transactions:create");
        if (
          await db.treasuryAccount.findFirst({
            where: { organizationId, name: { equals: input.name, mode: "insensitive" } },
          })
        )
          invalid("An account with this name already exists.");
        const treasury = await db.treasuryAccount.create({
          data: {
            organizationId,
            name: input.name,
            accountType: input.accountType,
            currency: "INR",
          },
        });
        id = await resolveAccount(db, organizationId, "", treasury.id);
      } else if (input.action === "OPENING") {
        if (new Date(input.date) > new Date()) invalid("An opening date cannot be in the future.");
        id = (
          await opening(client, ctx, input.bank, input.amount, input.reason, new Date(input.date))
        ).id;
      } else if (input.action === "CREATE") {
        if (input.parentId)
          await db.chartAccount.findFirstOrThrow({
            where: {
              organizationId,
              id: input.parentId,
              classification: input.classification,
              active: true,
            },
          });
        id = (
          await db.chartAccount.create({
            data: {
              organizationId,
              code: input.code,
              name: input.name,
              parentId: input.parentId,
              classification: input.classification,
              normal: normal(input.classification),
            },
          })
        ).id;
      } else {
        id = input.id;
        const account = await db.chartAccount.findFirstOrThrow({ where: { id, organizationId } });
        if (input.action === "MAP") {
          const purpose = input.purpose;
          if (
            !Object.hasOwn(purposes, purpose) ||
            purposes[purpose][0] !== account.classification ||
            account.treasuryId ||
            !account.active
          )
            invalid("Choose an active account with the correct classification.");
          await db.accountMapping.upsert({
            where: { organizationId_purpose: { organizationId, purpose } },
            create: { organizationId, purpose, accountId: id },
            update: { accountId: id },
          });
        } else {
          if (
            !input.active &&
            ((await db.journalLine.count({ where: { organizationId, accountId: id } })) ||
              (await db.accountMapping.count({ where: { organizationId, accountId: id } })) ||
              (await db.chartAccount.count({ where: { organizationId, parentId: id } })))
          )
            invalid("Cannot deactivate a used or mapped account.");
          await db.chartAccount.update({
            where: { organizationId, id },
            data: { active: input.active },
          });
        }
      }
      return {
        result: { id },
        input: {
          resourceType: "SYSTEM",
          resourceId: id,
          action: "ACCOUNTING_" + input.action,
          metadata: { ...input },
        },
      };
    });
    return ok(result);
  } catch (e) {
    return fail(e, 400);
  }
}
