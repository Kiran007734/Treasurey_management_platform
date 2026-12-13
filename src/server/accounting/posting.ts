import {checkReceipt} from "@/server/club/dues";
import { requireStepUp } from "@/server/security/mfa";
import { withAuditedTransaction } from "@/server/audit/audit.service";
import { allowedReturns, returnedLines, type Mode } from "./return-rules";
import { toMinorUnits } from "@/server/treasury/money";
import { createHash } from "node:crypto";

import type { Prisma, JournalKind } from "@prisma/client";
import type { TenantContext } from "@/server/tenant/context";
import type { PrismaClientLike } from "@/server/db/client";
import { requirePermission } from "@/server/permissions/rbac";
import {
  canonical,
  digest,
  invalid,
  normal,
  opposite,
  pair,
  purposes,
  validateLines,
  type Line,
} from "./rules";

export function books(client: PrismaClientLike) {
  return client as unknown as Prisma.TransactionClient;
}
export async function lockBooks(db: Prisma.TransactionClient, organizationId: string) {
  await db.$queryRaw`SELECT id FROM organizations WHERE id=${organizationId}::uuid FOR NO KEY UPDATE`;
}
export async function resolveAccount(
  db: Prisma.TransactionClient,
  organizationId: string,
  purpose: string,
  treasuryId?: string,
) {
  if (treasuryId) {
    const bank = await db.treasuryAccount.findFirst({
      where: { id: treasuryId, organizationId, isActive: true, currency: "INR" },
    });
    if (!bank) invalid("An active INR account in this workspace is required.");
    const account = await db.chartAccount.upsert({
      where: { treasuryId },
      update: {},
      create: {
        organizationId,
        treasuryId,
        classification: "ASSET",
        normal: "DEBIT",
        code: "BANK-" + bank.id,
        name: bank.name,
      },
    });
    if (!account.active || account.organizationId !== organizationId)
      invalid("Inactive treasury mapping.");
    return account.id;
  }
  if (!Object.hasOwn(purposes, purpose))
    invalid("This transaction requires an explicit accounting rule.");
  const [classification, name] = purposes[purpose];
  const mapping = await db.accountMapping.findUnique({
    where: { organizationId_purpose: { organizationId, purpose } },
    include: { account: true },
  });
  if (mapping) {
    if (
      mapping.account.classification !== classification ||
      !mapping.account.active ||
      mapping.account.treasuryId
    )
      invalid("Invalid account mapping.");
    return mapping.accountId;
  }
  const code = "SYS-" + purpose;
  const account = await db.chartAccount.upsert({
    where: { organizationId_code: { organizationId, code } },
    create: { organizationId, code, name, classification, normal: normal(classification) },
    update: {},
  });
  if (!account.active || account.classification !== classification)
    invalid("System account unavailable.");
  await db.accountMapping.create({ data: { organizationId, purpose, accountId: account.id } });
  return account.id;
}
type Source = {
  kind: JournalKind;
  returnOf?: string;
  returnMode?: string;
  returnAmount?: string;
  sourceKey: string;
  description: string;
  postingDate: Date;
  createdBy: string;
  transactionId?: string;
  openingAccountId?: string;
  reimbursementId?: string;
  eventId?: string | null;
  reversalOf?: string;
  correctionOf?: string;
  metadata: Prisma.InputJsonObject;
};
async function seal(
  db: Prisma.TransactionClient,
  ctx: TenantContext,
  source: Source,
  lines: Line[],
) {
  validateLines(lines);
  const organizationId = ctx.organizationId;
  const latest = await db.journal.aggregate({
    where: { organizationId },
    _max: { sequence: true },
  });
  const sequence = (latest._max.sequence ?? 0) + 1;
  const header = await db.journal.create({
    data: {
      ...source,
      organizationId,
      sequence,
      approvedBy: ctx.userId,
      reference: "J-" + String(sequence).padStart(8, "0"),
      status: "BUILDING",
      digest: digest(lines),
    },
  });
  await db.journalLine.createMany({
    data: lines.map((line, i) => ({
      ...line,
      organizationId,
      journalId: header.id,
      position: i + 1,
    })),
  });
  return db.journal.update({ where: { id: header.id }, data: { status: "POSTED" } });
}

export async function postTransaction(
  client: PrismaClientLike,
  ctx: TenantContext,
  id: string,
  originalId?: string,
) {
  const db = books(client),
    organizationId = ctx.organizationId;
  requirePermission(ctx, originalId ? "transactions:reverse" : "transactions:approve");
  await lockBooks(db, organizationId);
  const t = await db.transaction.findFirstOrThrow({ where: { id, organizationId } });
  const source: Source = {
    kind: "TRANSACTION",
    sourceKey: "tx:" + id,
    transactionId: id,
    postingDate: t.transactionDate,
    description: t.description,
    createdBy: t.createdBy,
    eventId: t.linkedEventId,
    metadata: {
      reference: t.referenceNumber,
      type: t.type,
      budget: t.linkedBudgetId,
      sponsorship: t.linkedSponsorshipId,
      claim: t.claimId,
    },
  };
  if (originalId) {
    const prior = await db.journal.findFirstOrThrow({
      where: { transactionId: originalId, organizationId },
      include: { lines: { orderBy: { position: "asc" } } },
    });
    if (await db.journal.findFirst({ where: { organizationId, returnOf: prior.id } }))
      invalid("Prior returns exist. Only the remaining amount may be returned.");
    const original = await db.transaction.findFirstOrThrow({
      where: { id: originalId, organizationId },
    });
    if (
      original.type === "REIMBURSEMENT_PAYMENT" &&
      (await db.reimbursement.findFirst({ where: { transactionId: originalId } }))
    )
      invalid("A paid claim requires a reviewed repayment before reversal.");
    if (original.linkedBudgetId && prior.lines.length) {
      const expense = await db.journalLine.findFirst({
        where: { organizationId, journalId: prior.id, account: { classification: "EXPENSE" } },
      });
      if (expense)
        await adjustBudget(
          db,
          organizationId,
          original.linkedBudgetId,
          original.category,
          original.amount.negated(),
        );
    }
    if (original.linkedSponsorshipId)
      await applyReceipt(
        db,
        organizationId,
        original.linkedSponsorshipId,
        original.amount.negated(),
      );
    return seal(
      db,
      ctx,
      { ...source, kind: "REVERSAL", reversalOf: prior.id, eventId: prior.eventId },
      opposite(canonical(prior.lines)),
    );
  }
  if(t.dueId) await checkReceipt(db,organizationId,t.dueId,t.linkedEventId,String(t.amount));
  if (t.correctsId) {
    const prior = await db.journal.findFirstOrThrow({
      where: { transactionId: t.correctsId, organizationId },
    });
    if (!(await db.journal.findFirst({ where: { organizationId, reversalOf: prior.id } })))
      invalid("Reverse the original before correcting it.");
    source.kind = "CORRECTION";
    source.correctionOf = prior.id;
  }
  if (t.linkedSponsorshipId) {
    const pledge = await db.sponsorship.findFirstOrThrow({
      where: { organizationId, id: t.linkedSponsorshipId },
    });
    if (pledge.eventId && pledge.eventId !== t.linkedEventId)
      invalid("Receipt must use the commitment's event.");
  }
  const bank = await resolveAccount(db, organizationId, "", t.accountId);
  const get = (purpose: string) => resolveAccount(db, organizationId, purpose);
  let dr: string, cr: string;
  switch (t.type) {
    case "TRANSFER":
      if (!t.destinationId || t.destinationId === t.accountId)
        invalid("Choose a distinct destination.");
      dr = await resolveAccount(db, organizationId, "", t.destinationId);
      cr = bank;
      break;
    case "INCOME":
    case "SPONSORSHIP_RECEIPT":
    case "MEMBERSHIP_COLLECTION":
      dr = bank;
      cr = await get(t.type);
      if (t.linkedSponsorshipId)
        await applyReceipt(db, organizationId, t.linkedSponsorshipId, t.amount);
      break;
    case "REIMBURSEMENT_PAYMENT":
      if (t.claimId) {
        requirePermission(ctx, "reimbursements:approve");
        const claim = await db.reimbursement.updateMany({
          where: {
            id: t.claimId,
            organizationId,
            status: "APPROVED",
            transactionId: null,
            amount: t.amount,
          },
          data: { transactionId: t.id, status: "PAID", paidAt: new Date() },
        });
        if (
          !claim.count ||
          !(await db.journal.findFirst({
            where: { organizationId, reimbursementId: t.claimId, kind: "LIABILITY" },
          }))
        )
          invalid("An approved unpaid liability of the same amount is required.");
      }
      dr = t.claimId ? await payable(db, organizationId, t.claimId) : await get("ADVANCE");
      cr = bank;
      break;
    default:
      dr = await get(t.type);
      cr = bank;
  }
  if (t.linkedBudgetId && purposes[t.type]?.[0] === "EXPENSE")
    await adjustBudget(db, organizationId, t.linkedBudgetId, t.category, t.amount);
  return seal(db, ctx, source, pair(dr, cr, t.amount.toString(), t.description));
}

async function applyReceipt(
  db: Prisma.TransactionClient,
  organizationId: string,
  id: string,
  amount: Prisma.Decimal,
) {
  const s = await db.sponsorship.findFirstOrThrow({ where: { id, organizationId } });
  const receivedAmount = s.receivedAmount.plus(amount),
    pendingAmount = s.committedAmount.minus(receivedAmount);
  if (s.status === "CLOSED" || pendingAmount.isNegative() || receivedAmount.isNegative())
    invalid("Invalid sponsorship receipt.");
  await db.sponsorship.update({
    where: { id, organizationId },
    data: {
      receivedAmount,
      pendingAmount,
      receivedDate: receivedAmount.isZero() ? null : new Date(),
      status: pendingAmount.isZero()
        ? "RECEIVED"
        : receivedAmount.isZero()
          ? "COMMITTED"
          : "PARTIAL",
    },
  });
}

export async function postClaim(
  client: PrismaClientLike,
  ctx: TenantContext,
  id: string,
  paid: boolean,
) {
  requirePermission(ctx, "reimbursements:approve");
  const db = books(client),
    organizationId = ctx.organizationId;
  await lockBooks(db, organizationId);
  const claim = await db.reimbursement.findFirstOrThrow({
    where: { id, organizationId },
    include: { member: true },
  });
  let dr: string, cr: string;
  if (!paid) {
    dr = await resolveAccount(db, organizationId, "REIMBURSEMENT");
    cr = await resolveAccount(db, organizationId, "PAYABLE");
  } else {
    if (!claim.transactionId) invalid("Missing payment.");
    const source = await db.journal.findFirstOrThrow({
      where: { organizationId, transactionId: claim.transactionId },
    });
    if (
      await db.journal.findFirst({
        where: {
          organizationId,
          OR: [
            { returnOf: source.id },
            { reversalOf: source.id },
            { kind: "SETTLEMENT", reimbursementId: id },
          ],
        },
      })
    )
      invalid("Use a new payment linked directly to the approved claim.");
    const payment = await db.journalLine.findFirstOrThrow({
      where: {
        organizationId,
        debit: claim.amount,
        journal: { transactionId: claim.transactionId },
        account: { classification: "ASSET", treasuryId: null },
      },
    });
    dr = await payable(db, organizationId, id);
    cr = payment.accountId;
  }
  return seal(
    db,
    ctx,
    {
      kind: paid ? "SETTLEMENT" : "LIABILITY",
      sourceKey: (paid ? "paid:" : "claim:") + id,
      reimbursementId: id,
      postingDate: new Date(),
      createdBy: claim.member.userId,
      eventId: claim.eventId,
      description: claim.description,
      metadata: { payment: claim.transactionId },
    },
    pair(dr, cr, claim.amount.toString(), claim.description),
  );
}
async function payable(db: Prisma.TransactionClient, organizationId: string, id: string) {
  return (
    await db.journalLine.findFirstOrThrow({
      where: {
        organizationId,
        journal: { kind: "LIABILITY", reimbursementId: id },
        account: { classification: "LIABILITY" },
        credit: { gt: 0 },
      },
    })
  ).accountId;
}

export async function opening(
  client: PrismaClientLike,
  ctx: TenantContext,
  id: string,
  amount: string,
  reason: string,
  date: Date,
) {
  requirePermission(ctx, "transactions:reconcile");
  const db = books(client),
    organizationId = ctx.organizationId;
  await lockBooks(db, organizationId);
  const bank = await resolveAccount(db, organizationId, "", id);
  if (
    (await db.journalLine.count({ where: { organizationId, accountId: bank } })) ||
    (await db.ledgerEntry.count({ where: { organizationId, accountId: id } })) ||
    (await db.treasuryAccount.count({ where: { id, openingBalance: { not: 0 } } }))
  )
    invalid("Account already has history. Reconciliation required.");
  const equity = await resolveAccount(db, organizationId, "OPENING");
  return seal(
    db,
    ctx,
    {
      kind: "OPENING",
      sourceKey: "opening:" + id,
      openingAccountId: id,
      postingDate: date,
      createdBy: ctx.userId,
      description: reason,
      metadata: { evidence: reason },
    },
    pair(bank, equity, amount, reason),
  );
}

async function adjustBudget(
  db: Prisma.TransactionClient,
  organizationId: string,
  budgetId: string,
  category: string,
  amount: Prisma.Decimal,
) {
  const changed = await db.budgetCategory.updateMany({
    where: {
      organizationId,
      budgetId,
      category,
      ...(amount.isNegative()
        ? { spentAmount: { gte: amount.negated() } }
        : { active:true, remainingAmount: { gte: amount }, budget: { status: "ACTIVE", deletedAt: null } }),
    },
    data: { spentAmount: { increment: amount }, remainingAmount: { decrement: amount } },
  });
  if (changed.count !== 1) invalid("Select a funded category on the active budget.");
}

type ReturnRequest = {
  originalId: string;
  mode: Mode;
  amount: string;
  reason: string;
  evidence: string;
};
export async function recordReturn(ctx: TenantContext, input: ReturnRequest) {
  requirePermission(ctx, "transactions:reverse");
  requireStepUp(ctx, "transactions:reverse");
  if (input.mode === "REPAYMENT") requirePermission(ctx, "reimbursements:approve");
  if (input.mode === "OPENING") requirePermission(ctx, "transactions:reconcile");
  const { organizationId } = ctx;
  const evidence = input.evidence.trim().toUpperCase(),
    reason = input.reason.trim();
  if (!/^[A-Z0-9._/-]{6,100}$/.test(evidence) || reason.length < 8 || reason.length > 500)
    invalid("A reason and unique statement reference are required.");
  const key = createHash("sha256").update(evidence).digest("hex");
  const { result } = await withAuditedTransaction(ctx, async (client) => {
    const db = books(client);
    await lockBooks(db, organizationId);
    const readOriginal = (id: string) =>
      db.journal.findFirstOrThrow({
        where: { id, organizationId, status: "POSTED" },
        include: { lines: { orderBy: { position: "asc" } } },
      });
    const original = await readOriginal(input.originalId);
    const tx = original.transactionId
      ? await db.transaction.findFirstOrThrow({
          where: { organizationId, id: original.transactionId },
        })
      : null;
    if (!allowedReturns(original.kind, tx?.type).includes(input.mode))
      invalid("This scenario needs accounting review.");
    if (await db.journal.findFirst({ where: { organizationId, sourceKey: "return:" + key } }))
      invalid("Statement reference already recorded.");
    const now = new Date();
    const post = async (prior: typeof original, mode: Mode | "CLEARING", claimId?: string) => {
      if (
        prior.postingDate > now ||
        (await db.journal.findFirst({ where: { organizationId, reversalOf: prior.id } }))
      )
        invalid("Source unavailable for return.");
      const used = await db.journal.aggregate({
        where: { organizationId, returnOf: prior.id },
        _sum: { returnAmount: true },
      });
      const lines = returnedLines(
        canonical(prior.lines),
        toMinorUnits(String(used._sum.returnAmount ?? 0)),
        input.amount,
        mode,
        reason,
      );
      return seal(
        db,
        ctx,
        {
          kind: "RETURN",
          returnOf: prior.id,
          returnAmount: input.amount,
          returnMode: mode,
          description: reason,
          createdBy: ctx.userId,
          postingDate: now,
          eventId: prior.eventId,
          sourceKey: (mode === "CLEARING" ? "clearing:" : "return:") + key,
          metadata: {
            original: prior.reference,
            evidence,
            claimId: claimId ?? null,
            transactionId: tx?.id ?? null,
          },
        },
        lines,
      );
    };
    let claimId: string | undefined, clearingId: string | undefined;
    if (input.mode === "REPAYMENT" && tx) {
      const claim = await db.reimbursement.findFirst({
        where: { organizationId, transactionId: tx.id, status: "PAID", amount: tx.amount },
        include: { member: true },
      });
      if (!claim || claim.member.userId === ctx.userId)
        invalid("An independent officer must confirm a paid claim.");
      claimId = claim.id;
      const liability = await payable(db, organizationId, claim.id);
      if (!original.lines.some((l) => l.accountId === liability && l.debit.equals(tx.amount))) {
        const match = await db.journal.findFirstOrThrow({
          where: { organizationId, kind: "SETTLEMENT", reimbursementId: claim.id },
        });
        const settlement = await readOriginal(match.id);
        if (
          (match.metadata as { payment?: string })?.payment !== tx.id ||
          !settlement.lines.some((l) => l.accountId === liability && l.debit.equals(tx.amount)) ||
          !settlement.lines.some((l) =>
            original.lines.some(
              (p) =>
                p.accountId === l.accountId &&
                l.credit.equals(tx.amount) &&
                p.debit.equals(tx.amount),
            ),
          )
        )
          invalid("Payment and clearing evidence disagree.");
        clearingId = (await post(settlement, "CLEARING", claim.id)).id;
      }
      await db.reimbursement.update({
        where: { id: claim.id, organizationId, status: "PAID", transactionId: tx.id },
        data: { status: "APPROVED", transactionId: null, paidAt: null },
      });
    }
    const journal = await post(original, input.mode, claimId);
    const delta = journal.returnAmount!.negated();
    if (tx?.linkedBudgetId && purposes[tx.type]?.[0] === "EXPENSE")
      await adjustBudget(db, organizationId, tx.linkedBudgetId, tx.category, delta);
    if (tx?.linkedSponsorshipId)
      await applyReceipt(db, organizationId, tx.linkedSponsorshipId, delta);
    return {
      result: { journalId: journal.id, reference: journal.reference },
      input: {
        action: "JOURNAL_" + input.mode,
        resourceType: claimId ? "REIMBURSEMENT" : "SYSTEM",
        resourceId: claimId ?? journal.id,
        metadata: {
          ...input,
          evidence,
          journalId: journal.id,
          clearingId: clearingId ?? null,
          paymentId: tx?.id ?? null,
        },
      },
    };
  });
  return result;
}
