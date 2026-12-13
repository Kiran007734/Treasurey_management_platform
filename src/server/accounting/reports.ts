import { allowedReturns } from "./return-rules";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getDb } from "@/server/db/client";
import { toMinorUnits as units } from "@/server/treasury/money";
import { minorToDecimal as money } from "@/server/reports/analytics.service";
import { canonical, digest, normal } from "./rules";

export async function snapshot(db: Prisma.TransactionClient, organizationId: string) {
  const where = { organizationId };
  const accounts = await db.chartAccount.findMany({ where, orderBy: { code: "asc" } });
  const journals = await db.journal.findMany({ where, orderBy: { sequence: "asc" } });
  const lines = await db.journalLine.findMany({ where, orderBy: { position: "asc" } });
  const transactions = await db.transaction.findMany({
    where,
    select: {
      id: true,
      status: true,
      type: true,
      amount: true,
      accountId: true,
      destinationId: true,
      correctsId: true,
      linkedSponsorshipId: true,
    },
  });
  const claims = await db.reimbursement.findMany({
    where,
    select: { id: true, status: true, amount: true, transactionId: true },
  });
  const banks = await db.treasuryAccount.findMany({
    where,
    select: { id: true, name: true, openingBalance: true, currency: true, isActive: true },
  });
  const legacy = await db.ledgerEntry.findMany({ where, orderBy: { sequenceNumber: "asc" } });
  const links = await db.transactionReversal.findMany({ where });
  const mappings = await db.accountMapping.findMany({ where });
  const sponsors = await db.sponsorship.findMany({
    where,
    select: { id: true, receivedAmount: true },
  });
  return {
    organizationId,
    accounts,
    journals,
    lines,
    transactions,
    claims,
    banks,
    legacy,
    links,
    mappings,
    sponsors,
  };
}
type Snapshot = Awaited<ReturnType<typeof snapshot>>;
type Rows = Snapshot["lines"];
function byAccount(rows: Rows) {
  const totals = new Map<string, bigint>();
  for (const l of rows)
    totals.set(
      l.accountId,
      (totals.get(l.accountId) ?? 0n) + units(String(l.debit)) - units(String(l.credit)),
    );
  return totals;
}
export function inspect(s: Snapshot) {
  const errors: { code: string; source: string }[] = [];
  const flag = (code: string, source: string) => errors.push({ code, source });
  const identities = new Set<string>();
  const seen = new Set<string>(),
    sources = new Map<string, string>();
  const journals = new Map(s.journals.map((j) => [j.id, j]));
  const accounts = new Map(s.accounts.map((a) => [a.id, a]));
  const transactions = new Map(s.transactions.map((t) => [t.id, t]));
  const groups = new Map<string, Rows>();
  const bankTotals = new Map<string, bigint>();
  const expected = new Map<string, bigint>();
  const add = (id: string, n: bigint) => expected.set(id, (expected.get(id) ?? 0n) + n);
  for (const l of s.lines) {
    if (!journals.has(l.journalId)) flag("ORPHAN", l.id);
    const a = accounts.get(l.accountId);
    if (!a) flag("MISSING_ACCOUNT", l.id);
    if (l.organizationId !== s.organizationId || (a && a.organizationId !== s.organizationId))
      flag("TENANT", l.id);
    if (a && !a.active) flag("INACTIVE", l.id);
    const group = groups.get(l.journalId) ?? [];
    group.push(l);
    groups.set(l.journalId, group);
  }
  const returned = new Map<string, bigint>();
  let balanced = 0;
  for (const [index, j] of s.journals.entries()) {
    const rows = groups.get(j.id) ?? [],
      ref = j.reference;
    if (j.organizationId !== s.organizationId) flag("TENANT", ref);
    if (j.sequence !== index + 1) flag("SEQUENCE", ref);
    if (j.status !== "POSTED") flag("UNSEALED", ref);
    if (seen.has(j.sourceKey) || (j.transactionId && sources.has(j.transactionId)))
      flag("DUPLICATE", ref);
    const identity =
      j.kind === "RETURN"
        ? j.sourceKey
        : (j.transactionId ?? j.kind + ":" + (j.reimbursementId ?? j.openingAccountId));
    if (!seen.has(j.sourceKey) && !j.transactionId && identities.has(identity))
      flag("DUPLICATE", ref);
    identities.add(identity);
    seen.add(j.sourceKey);
    if (j.transactionId) sources.set(j.transactionId, j.id);
    const t = j.transactionId ? transactions.get(j.transactionId) : null;
    const claim = s.claims.find((c) => c.id === j.reimbursementId);
    const opening = s.banks.find((b) => b.id === j.openingAccountId);
    if (
      j.kind === "OPENING"
        ? !opening || !j.description.trim()
        : ["LIABILITY", "SETTLEMENT"].includes(j.kind)
          ? !claim
          : j.kind === "RETURN"
            ? !j.returnOf || !journals.has(j.returnOf)
            : !t
    )
      flag("SOURCE", ref);
    try {
      let dr = 0n,
        cr = 0n;
      for (const l of rows) {
        const d = units(String(l.debit)),
          c = units(String(l.credit));
        if ((d === 0n) === (c === 0n)) flag("LINE", ref);
        dr += d;
        cr += c;
        const bank = accounts.get(l.accountId)?.treasuryId;
        if (bank) bankTotals.set(bank, (bankTotals.get(bank) ?? 0n) + d - c);
      }
      if (dr !== cr || !dr || new Set(rows.map((l) => l.accountId)).size < 2)
        flag("UNBALANCED", ref);
      else balanced++;
      if (digest(canonical(rows)) !== j.digest) flag("DIGEST", ref);
      if (
        t &&
        (!["APPROVED", "RECONCILED", "PAID", "REVERSED"].includes(t.status) ||
          units(String(t.amount)) !== dr)
      )
        flag("SOURCE_AMOUNT", ref);
      if (claim && units(String(claim.amount)) !== dr) flag("CLAIM_AMOUNT", ref);
      if (opening) add(opening.id, dr);
      if (j.kind === "RETURN" && j.returnOf) {
        const parent = journals.get(j.returnOf);
        const original = groups.get(j.returnOf) ?? [];
        const max = original.reduce((sum, l) => sum + units(String(l.debit)), 0n);
        const n = units(String(j.returnAmount));
        const cumulative = (returned.get(j.returnOf) ?? 0n) + n;
        returned.set(j.returnOf, cumulative);
        const tx = transactions.get(parent?.transactionId ?? "");
        const valid =
          parent &&
          (j.returnMode === "CLEARING"
            ? parent.kind === "SETTLEMENT"
            : allowedReturns(parent.kind, tx?.type).some((mode) => mode === j.returnMode));
        if (
          !valid ||
          !parent ||
          parent.sequence >= j.sequence ||
          parent.postingDate > j.postingDate ||
          cumulative > max ||
          n !== dr ||
          rows.length !== 2 ||
          original.length !== 2 ||
          s.journals.some((r) => r.reversalOf === j.returnOf) ||
          (["OPENING", "REPAYMENT", "CLEARING"].includes(j.returnMode ?? "") && n !== max) ||
          !rows.every((l) =>
            original.some(
              (p) =>
                l.accountId === p.accountId &&
                (l.debit.equals(money(n)) ? p.credit.gt(0) : p.debit.gt(0)),
            ),
          )
        )
          flag("REVERSAL", ref);
        if (parent?.openingAccountId) add(parent.openingAccountId, -n);
      }
      if (j.kind === "REVERSAL") {
        const orig = j.reversalOf && journals.get(j.reversalOf);
        if (
          !orig ||
          !s.links.some(
            (x) =>
              x.reversalTransactionId === j.transactionId &&
              x.originalTransactionId === orig.transactionId,
          ) ||
          [...byAccount([...rows, ...(groups.get(orig.id) ?? [])]).values()].some((v) => v !== 0n)
        )
          flag("REVERSAL", ref);
      }
      if (
        j.kind === "CORRECTION" &&
        (!j.correctionOf || !s.journals.some((x) => x.reversalOf === j.correctionOf))
      )
        flag("CORRECTION", ref);
    } catch {
      flag("PRECISION", ref);
    }
  }
  const projected = new Set(s.legacy.map((e) => e.transactionId));
  for (const t of s.transactions) {
    if (!["APPROVED", "PAID", "RECONCILED", "REVERSED"].includes(t.status)) continue;
    if (!projected.has(t.id)) flag("MISSING_PROJECTION", t.id);
    if (!sources.has(t.id)) flag("MISSING_POSTING", t.id);
    if (t.status === "REVERSED" && !s.links.some((x) => x.originalTransactionId === t.id))
      flag("REVERSAL", t.id);
    if (t.status === "REVERSED" || t.type === "REVERSAL") continue;
    const n = units(String(t.amount)) - (returned.get(sources.get(t.id) ?? "") ?? 0n);
    add(
      t.accountId,
      ["INCOME", "SPONSORSHIP_RECEIPT", "MEMBERSHIP_COLLECTION"].includes(t.type) ? n : -n,
    );
    if (t.type === "TRANSFER" && t.destinationId) add(t.destinationId, n);
  }
  for (const b of s.banks) {
    if (!b.openingBalance.isZero()) flag("HISTORICAL_OPENING", b.id);
    if ((expected.get(b.id) ?? 0n) !== (bankTotals.get(b.id) ?? 0n)) flag("BANK_BALANCE", b.id);
  }
  const prior = new Map<string, bigint>();
  for (const [index, e] of s.legacy.entries()) {
    const id = sources.get(e.transactionId);
    if (!id) flag("LEGACY_UNMAPPED", e.transactionId);
    const value = units(String(e.amount)) * (e.entryType === "CREDIT" ? 1n : -1n);
    const before = prior.get(e.accountId) ?? 0n;
    const line =
      id && groups.get(id)?.find((l) => accounts.get(l.accountId)?.treasuryId === e.accountId);
    try {
      if (
        !line ||
        !e.runningBalance.equals(money(before)) ||
        !e.balanceAfterEntry?.equals(money(before + value)) ||
        units(String(line.debit)) - units(String(line.credit)) !== value
      )
        flag("PROJECTION", e.transactionId);
    } catch {
      flag("PRECISION", e.transactionId);
    }
    prior.set(e.accountId, before + value);
    if (e.sequenceNumber !== BigInt(index + 1)) flag("LEGACY_SEQUENCE", e.transactionId);
  }
  for (const c of s.claims) {
    if (
      ["APPROVED", "PAID"].includes(c.status) &&
      !s.journals.some((j) => j.kind === "LIABILITY" && j.reimbursementId === c.id)
    )
      flag("UNMAPPED_CLAIM", c.id);
    if (c.status === "PAID" && (!c.transactionId || !sources.has(c.transactionId)))
      flag("UNMAPPED_PAYMENT", c.id);
  }
  for (const p of s.sponsors) {
    const received = s.transactions
      .filter((t) => t.linkedSponsorshipId === p.id && sources.has(t.id) && t.status !== "REVERSED")
      .reduce(
        (sum, t) => sum + units(String(t.amount)) - (returned.get(sources.get(t.id) ?? "") ?? 0n),
        0n,
      );
    if (!p.receivedAmount.equals(money(received))) flag("SPONSOR_BALANCE", p.id);
  }
  const history = errors.some((e) =>
    [
      "HISTORICAL_OPENING",
      "LEGACY_UNMAPPED",
      "MISSING_POSTING",
      "UNMAPPED_CLAIM",
      "UNMAPPED_PAYMENT",
      "SPONSOR_BALANCE",
    ].includes(e.code),
  );
  return {
    at: new Date().toISOString(),
    organizations: 1,
    posted: s.journals.length,
    balanced,
    unbalanced: s.journals.length - balanced,
    orphaned: errors.filter((e) => e.code === "ORPHAN").length,
    duplicates: errors.filter((e) => e.code === "DUPLICATE").length,
    reversals: errors.filter((e) => e.code === "REVERSAL").length,
    balances: errors.filter((e) => ["PROJECTION", "BANK_BALANCE"].includes(e.code)).length,
    history: history ? "Review required" : s.journals.length ? "Mapped" : "No postings",
    errors,
  };
}

export function statements(s: Snapshot, from = "", to = "9999-12-31") {
  const audit = inspect(s);
  const asOf = s.journals.filter(
    (j) => j.status === "POSTED" && j.postingDate.toISOString().slice(0, 10) <= to,
  );
  const txTypes = new Map(s.transactions.map((t) => [t.id, t.type]));
  const reversed = new Set(s.journals.map((j) => j.reversalOf).filter(Boolean));
  const credits = new Map<string, bigint>();
  for (const entry of s.journals)
    if (entry.returnOf)
      credits.set(
        entry.returnOf,
        (credits.get(entry.returnOf) ?? 0n) + units(String(entry.returnAmount)),
      );
  const period = asOf.filter((j) => j.postingDate.toISOString().slice(0, 10) >= from);
  const dates = new Map(asOf.map((j) => [j.id, j.postingDate.toISOString().slice(0, 10)]));
  const lines = s.lines.filter((l) => dates.has(l.journalId));
  const totals = byAccount(lines);
  const activity = byAccount(lines.filter((l) => dates.get(l.journalId)! >= from));
  let debit = 0n,
    credit = 0n,
    assets = 0n,
    liabilities = 0n,
    equity = 0n,
    cash = 0n,
    income = 0n,
    expenses = 0n;
  const trial = s.accounts.map((a) => {
    const n = totals.get(a.id) ?? 0n,
      m = activity.get(a.id) ?? 0n;
    const dr = n > 0n ? n : 0n,
      cr = n < 0n ? -n : 0n;
    debit += dr;
    credit += cr;
    if (a.treasuryId) cash += n;
    switch (a.classification) {
      case "ASSET":
        assets += n;
        break;
      case "LIABILITY":
        liabilities -= n;
        break;
      case "EQUITY":
        equity -= n;
        break;
      case "INCOME":
        income -= m;
        equity -= n;
        break;
      case "EXPENSE":
        expenses += m;
        equity -= n;
        break;
    }
    return {
      ...a,
      debit: money(dr),
      credit: money(cr),
      balance: money(normal(a.classification) === "DEBIT" ? n : -n),
    };
  });
  const grouped = new Map<string, Rows>();
  for (const line of lines) {
    const rows = grouped.get(line.journalId) ?? [];
    rows.push(line);
    grouped.set(line.journalId, rows);
  }
  return {
    audit,
    trial,
    banks: s.banks,
    mappings: s.mappings,
    complete:
      asOf.length > 0 &&
      !audit.errors.length &&
      debit === credit &&
      assets === liabilities + equity,
    summary: {
      debit: money(debit),
      credit: money(credit),
      assets: money(assets),
      liabilities: money(liabilities),
      equity: money(equity),
      cash: money(cash),
      income: money(income),
      expenses: money(expenses),
      net: money(income - expenses),
    },
    register: period.map((j) => {
      const lines = canonical(grouped.get(j.id) ?? []);
      const used = credits.get(j.id) ?? 0n;
      const remaining = lines.reduce((sum, l) => sum + units(l.debit), 0n) - used;
      const modes = allowedReturns(j.kind, txTypes.get(j.transactionId ?? ""));
      const paid = s.claims.some(
        (c) => c.status === "PAID" && c.transactionId && c.transactionId === j.transactionId,
      );
      return {
        ...j,
        lines,
        remaining: money(remaining),
        hasReturns: used > 0n,
        fullyReversed: reversed.has(j.id),
        originalReference: s.journals.find((x) => x.id === j.returnOf)?.reference,
        returnModes:
          remaining > 0n && !reversed.has(j.id)
            ? modes.filter((mode) => mode !== "REPAYMENT" || paid)
            : [],
      };
    }),
  };
}

export async function readBooks(organizationId: string, from?: string, to?: string) {
  const db = getDb() as unknown as PrismaClient;
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      return statements(await snapshot(tx, organizationId), from, to);
    },
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
}
