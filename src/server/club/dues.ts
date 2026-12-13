import type { Prisma } from "@prisma/client";
import { toMinorUnits as cents } from "@/server/treasury/money";
import { minorToDecimal as amount } from "@/server/reports/analytics.service";
import { invalid } from "@/server/accounting/rules";

export async function balances(
  db: Prisma.TransactionClient,
  organizationId: string,
  filter: { id?: string; memberId?: string } = {},
) {
  const dues = await db.clubDue.findMany({
    where: { organizationId, ...filter },
    orderBy: { dueDate: "asc" },
  });
  const payments = await db.transaction.findMany({
    where: { organizationId, dueId: { in: dues.map((d) => d.id) } },
    select: {
      id: true,
      dueId: true,
      amount: true,
      referenceNumber: true,
      status: true,
      transactionDate: true,
    },
    orderBy: { transactionDate: "desc" },
  });
  const posted = await db.journal.findMany({
    where: { organizationId, status: "POSTED", transactionId: { in: payments.map((p) => p.id) } },
    select: { id: true, transactionId: true },
  });
  const ids = posted.map((j) => j.id);
  const corrections = await db.journal.findMany({
    where: {
      organizationId,
      status: "POSTED",
      OR: [{ returnOf: { in: ids } }, { reversalOf: { in: ids } }],
    },
    select: { returnOf: true, reversalOf: true, returnAmount: true, reference: true },
  });
  const sources = new Map(posted.map((j) => [j.transactionId, j.id]));
  const today = new Date().toISOString().slice(0, 10);
  return dues.map((d) => {
    let paid = 0n;
    const history = payments
      .filter((p) => p.dueId === d.id)
      .map((p) => {
        const source = sources.get(p.id);
        const changes = source
          ? corrections.filter((c) => c.returnOf === source || c.reversalOf === source)
          : [];
        const net =
          !source || changes.some((c) => c.reversalOf)
            ? 0n
            : cents(String(p.amount)) -
              changes.reduce((v, c) => v + cents(String(c.returnAmount)), 0n);
        paid += net;
        return { ...p, net: amount(net), corrections: changes.map((c) => c.reference) };
      });
    const left = cents(String(d.expected)) - paid;
    const overdue = left > 0n && d.dueDate.toISOString().slice(0, 10) < today;
    return {
      ...d,
      history,
      paid: amount(paid),
      outstanding: amount(left),
      overdue,
      status: left === 0n ? "Paid" : paid ? "Partially paid" : "Pending",
    };
  });
}
export async function checkReceipt(
  db: Prisma.TransactionClient,
  organizationId: string,
  dueId: string,
  eventId: string | null,
  amount: string,
) {
  const [due] = await balances(db, organizationId, { id: dueId });
  if (!due || due.eventId !== eventId || cents(amount) > cents(due.outstanding))
    invalid("Check the contribution, event and outstanding amount.");
}
