require("tsx/cjs");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
let phase = "initialization";
async function verify() {
  if (
    process.env.DATABASE_URL !== process.env.FLOW_DISPOSABLE_DB ||
    !process.env.DATABASE_URL.startsWith("postgresql://flow_test:")
  )
    throw Error();
  const { getDb } = require("../../src/server/db/client.ts");
  const { opening, postTransaction, postClaim } = require("../../src/server/accounting/posting.ts");
  const db = getDb();
  assert.equal(await db.organization.count(), 0);
  const org = (slug) =>
    db.organization.create({
      data: {
        slug,
        name: slug,
        contactEmail: "test@example.invalid",
        institution: "Test",
        status: "ACTIVE",
      },
    });
  const { id: organizationId } = await org("books");
  const other = await org("other");
  const { id: userId } = await db.user.create({
    data: { name: "Fixture", email: "books@example.invalid" },
  });
  const ctx = { role: "TREASURER", organizationId, userId };
  const bank = (name, owner = organizationId) =>
    db.treasuryAccount.create({ data: { organizationId: owner, name } });
  const a = await bank("Bank"),
    b = await bank("Cash"),
    foreign = await bank("Other", other.id);
  phase = "opening";
  const open = () =>
    db.$transaction((tx) => opening(tx, ctx, a.id, "100.10", "Opening statement", new Date()));
  await open();
  await assert.rejects(open());
  console.log("PASS opening and duplicate denial");
  const draft = (type, amount, extra = {}) =>
    db.transaction.create({
      data: {
        organizationId,
        accountId: a.id,
        type,
        amount,
        category: "Fixture",
        createdBy: userId,
        description: "Test posting",
        referenceNumber: randomUUID(),
        ...extra,
      },
    });
  async function post(t) {
    return db.$transaction(async (tx) => {
      const j = await postTransaction(tx, ctx, t.id);
      await require("../../src/server/ledger/ledger.service.ts").appendTransactionLedgerEntry(
        ctx,
        tx,
        {
          organizationId,
          transactionId: t.id,
          accountId: a.id,
          amount: String(t.amount),
          transactionType: t.type,
        },
      );
      await tx.transaction.update({ where: { id: t.id }, data: { status: "APPROVED" } });
      return j;
    });
  }
  phase = "postings";
  const income = await draft("INCOME", "50.25");
  const outcomes = await Promise.allSettled([post(income), post(income)]);
  assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
  const expense = await draft("EXPENSE", "12.35");
  await Promise.all([
    post(expense),
    post(await draft("TRANSFER", "25.00", { destinationId: b.id })),
  ]);
  await assert.rejects(post(await draft("TRANSFER", "1", { destinationId: foreign.id })));
  console.log("PASS income, expense, transfer, parallel retry, organization isolation");
  phase = "reversal";
  const { reverseTreasuryTransaction } = require("../../src/server/treasury/treasury.service.ts");
  const prior = await db.journal.findUniqueOrThrow({
    where: { transactionId: expense.id },
    include: { lines: true },
  });
  const reverse = () => reverseTreasuryTransaction(ctx, expense.id, "Correct receipt amount");
  const attempts = await Promise.allSettled([reverse(), reverse()]);
  if (attempts.every((a) => a.status === "rejected")) throw attempts[0].reason;
  assert.equal(attempts.filter((o) => o.status === "fulfilled").length, 1);
  assert.deepEqual(
    await db.journal.findUnique({ where: { id: prior.id }, include: { lines: true } }),
    prior,
  );
  await assert.rejects(
    db.journalLine.update({ where: { id: prior.lines[0].id }, data: { description: "change" } }),
  );
  await post(await draft("EXPENSE", "10.15", { correctsId: expense.id }));
  console.log("PASS concurrent reversal, immutable lines and correction");
  phase = "liability";
  const member = await db.membership.create({
    data: { organizationId, userId, role: "TREASURER" },
  });
  const claim = await db.$transaction(async (tx) => {
    const c = await tx.reimbursement.create({
      data: {
        organizationId,
        memberId: member.id,
        category: "Other",
        description: "Travel",
        amount: "20.05",
        status: "APPROVED",
      },
    });
    await postClaim(tx, ctx, c.id, false);
    return c;
  });
  const { readBooks, snapshot, inspect } = require("../../src/server/accounting/reports.ts");
  assert.equal((await readBooks(organizationId)).summary.liabilities, "20.05");
  await post(await draft("REIMBURSEMENT_PAYMENT", "20.05", { claimId: claim.id }));
  await assert.rejects(post(await draft("REIMBURSEMENT_PAYMENT", "20.05", { claimId: claim.id })));
  console.log("PASS liability recognition, payment, duplicate settlement prevention");
  phase = "sponsorship";
  const sponsor = await db.sponsor.create({ data: { organizationId, name: "Sponsor" } });
  const pledge = await db.sponsorship.create({
    data: { organizationId, sponsorId: sponsor.id, committedAmount: "20", pendingAmount: "20" },
  });
  await post(await draft("SPONSORSHIP_RECEIPT", "20", { linkedSponsorshipId: pledge.id }));
  assert.equal(
    String((await db.sponsorship.findUnique({ where: { id: pledge.id } })).receivedAmount),
    "20",
  );
  phase = "reconciliation";
  const report = await readBooks(organizationId);
  if (!report.complete) console.log(report.audit.errors.map((e) => e.code));
  assert.ok(report.complete);
  assert.deepEqual(report.summary, {
    assets: "140.15",
    cash: "140.15",
    equity: "140.15",
    liabilities: "0.00",
    income: "70.25",
    expenses: "30.20",
    net: "40.05",
    debit: "170.35",
    credit: "170.35",
  });
  console.log("PASS sponsor receipt, balances, trial 170.35, assets and equity 140.15");
  const clean = await snapshot(db, organizationId);
  const cases = [
    ["INACTIVE", (s) => (s.accounts = s.accounts.map((a) => ({ ...a, active: false })))],
    ["PRECISION", (s) => (s.lines[0] = { ...s.lines[0], debit: "0.001" })],
    [
      "MISSING_POSTING",
      (s) => (s.journals = s.journals.filter((j) => j.transactionId !== income.id)),
    ],
    ["MISSING_PROJECTION", (s) => (s.legacy = [])],
    [
      "BANK_BALANCE",
      (s) =>
        (s.transactions = s.transactions.map((t) =>
          t.id === income.id ? { ...t, amount: "100.99" } : t,
        )),
    ],
    [
      "HISTORICAL_OPENING",
      (s) => (s.banks = s.banks.map((b) => ({ ...b, openingBalance: b.openingBalance.plus("1") }))),
    ],
    ["LEGACY_UNMAPPED", (s) => (s.legacy[0] = { ...s.legacy[0], transactionId: randomUUID() })],
    ["UNBALANCED", (s) => (s.lines[0] = { ...s.lines[0], debit: "777" })],
    ["MISSING_ACCOUNT", (s) => (s.accounts = [])],
    ["TENANT", (s) => (s.accounts = s.accounts.map((a) => ({ ...a, organizationId: other.id })))],
    ["DUPLICATE", (s) => s.journals.push(s.journals[0])],
    ["SOURCE", (s) => (s.transactions = [])],
    ["REVERSAL", (s) => (s.links = [])],
    ["PROJECTION", (s) => (s.legacy[0] = { ...s.legacy[0], balanceAfterEntry: null })],
    ["SEQUENCE", (s) => s.journals.reverse()],
    ["ORPHAN", (s) => (s.lines[0] = { ...s.lines[0], journalId: "absent" })],
    ["DIGEST", (s) => (s.lines[0] = { ...s.lines[0], description: "changed" })],
  ];
  for (const [code, change] of cases) {
    phase = code;
    const sample = {
      ...clean,
      journals: [...clean.journals],
      lines: [...clean.lines],
      legacy: [...clean.legacy],
    };
    change(sample);
    assert.ok(inspect(sample).errors.some((e) => e.code === code));
  }
  assert.equal((await readBooks(organizationId)).audit.errors.length, 0);
  console.log(
    "PASS " + cases.length + " independent reconciliation fault cases on snapshot copies",
  );
  phase = "database enforcement";
  const [first, second] = prior.lines;
  const attempt = async (amount, mode) => {
    let reached = false;
    await assert.rejects(
      db.$transaction(async (tx) => {
        const h = await tx.journal.create({
          data: {
            organizationId,
            reference: "probe",
            sequence: 100,
            sourceKey: "probe",
            status: "BUILDING",
            description: "Constraint check",
            createdBy: userId,
            approvedBy: userId,
            metadata: {},
            digest: "0".repeat(64),
            postingDate: new Date(),
            kind: "OPENING",
            openingAccountId: b.id,
          },
        });
        if (mode === "empty") reached = true;
        else {
          await tx.journalLine.create({
            data: {
              organizationId,
              journalId: h.id,
              accountId: first.accountId,
              position: 1,
              description: "probe",
              debit: "1",
              credit: "0",
            },
          });
          if (mode === "cross") reached = true;
          await tx.journalLine.create({
            data: {
              organizationId,
              journalId: h.id,
              accountId: mode === "cross" ? otherAccount.id : second.accountId,
              position: 2,
              description: "probe",
              debit: "0",
              credit: amount,
            },
          });
          if (mode === "unequal") reached = true;
        }
        await tx.journal.update({ where: { id: h.id }, data: { status: "POSTED" } });
        reached = false;
        throw Error("Guard did not reject invalid journal");
      }),
    );
    assert.ok(reached);
  };
  const otherAccount = await db.chartAccount.create({
    data: {
      organizationId: other.id,
      name: "Other",
      code: "OTHER",
      classification: "ASSET",
      normal: "DEBIT",
    },
  });
  for (const mode of ["empty", "unequal", "cross"]) await attempt("2", mode);
  console.log("PASS database rejects empty, unbalanced and cross-tenant journals");
  phase = "budget and event";
  const now = new Date();
  const budget = await db.budget.create({
    data: {
      organizationId,
      name: "Event budget",
      scope: "EVENT",
      totalAllocated: "12",
      startDate: now,
      endDate: new Date(+now + 86400000),
      createdBy: userId,
    },
  });
  const category = await db.budgetCategory.create({
    data: {
      organizationId,
      budgetId: budget.id,
      category: "Fixture",
      allocatedAmount: "12",
      remainingAmount: "12",
    },
  });
  const event = await db.event.create({
    data: {
      organizationId,
      name: "Event",
      budgetId: budget.id,
      startDate: now,
      endDate: new Date(+now + 86400000),
      createdBy: userId,
    },
  });
  const linked = { linkedEventId: event.id, linkedBudgetId: budget.id };
  await post(await draft("INCOME", "5", linked));
  const spend = await draft("EXPENSE", "7.50", linked);
  await post(spend);
  await assert.rejects(post(await draft("EXPENSE", "5", linked)));
  assert.equal(
    (
      await db.budgetCategory.findUniqueOrThrow({ where: { id: category.id } })
    ).remainingAmount.toString(),
    "4.5",
  );
  assert.equal(await db.journal.count({ where: { eventId: event.id } }), 2);
  await reverseTreasuryTransaction(ctx, spend.id, "Return to allocation");
  assert.equal(
    (
      await db.budgetCategory.findUniqueOrThrow({ where: { id: category.id } })
    ).remainingAmount.toString(),
    "12",
  );
  assert.equal((await readBooks(organizationId)).audit.errors.length, 0);
  console.log("PASS event income, spending, overspend denial and reversal");
  const { recordReturn } = require("../../src/server/accounting/posting.ts");
  const reviewer = await db.user.create({
    data: { name: "Reviewer", email: "review@example.invalid" },
  });
  await db.membership.create({ data: { userId: reviewer.id, organizationId, role: "TREASURER" } });
  const officer = { ...ctx, userId: reviewer.id, mfaEnabled: true, stepUpVerifiedAt: new Date() };
  const load = (where) =>
    db.journal.findFirstOrThrow({
      where: { organizationId, ...where },
      include: { lines: { orderBy: { position: "asc" } } },
    });
  const perform = async (where, mode, amount, cash, liabilities = "0.00") => {
    phase = mode;
    const original = await load(where);
    const input = {
      originalId: original.id,
      amount,
      mode,
      reason: "Documented return",
      evidence: randomUUID(),
    };
    await assert.rejects(recordReturn({ ...officer, role: "MEMBER" }, input));
    await assert.rejects(recordReturn({ ...officer, organizationId: other.id }, input));
    await assert.rejects(recordReturn({ ...officer, stepUpVerifiedAt: null }, input));
    if (mode === "REPAYMENT") await assert.rejects(recordReturn({ ...officer, userId }, input));
    const results = await Promise.allSettled(
      [input, { ...input, evidence: randomUUID() }].map((i) => recordReturn(officer, i)),
    );
    const success = results.filter((r) => r.status === "fulfilled");
    if (!success.length) throw results[0].reason;
    assert.equal(success.length, 1);
    const entry = await load({ id: success[0].value.journalId });
    assert.equal(entry.returnOf, original.id);
    assert.equal(entry.returnMode, mode);
    await assert.rejects(
      recordReturn(officer, { ...input, evidence: entry.metadata.evidence, amount: "0.01" }),
    );
    assert.deepEqual(await load({ id: original.id }), original);
    assert.equal(
      await db.auditLog.count({
        where: {
          organizationId,
          action: "JOURNAL_" + mode,
          resourceId: mode === "REPAYMENT" ? claim.id : entry.id,
        },
      }),
      1,
    );
    const check = await readBooks(organizationId);
    if (!check.complete) console.log(check.audit.errors.map((e) => e.code));
    assert.ok(check.complete);
    assert.equal(check.summary.debit, check.summary.credit);
    assert.equal(check.summary.cash, cash);
    assert.equal(check.summary.liabilities, liabilities);
    console.log(
      "PASS",
      mode,
      "race, replay, authorization, immutability, audit, trial and balances",
      cash,
    );
  };
  const { Decimal } = require("@prisma/client").Prisma;
  const base = new Decimal((await readBooks(organizationId)).summary.cash);
  const cash = (delta) => base.add(delta).toFixed(2);
  await perform({ transactionId: income.id }, "PARTIAL", "40.20", cash("-40.20"));
  await assert.rejects(reverseTreasuryTransaction(ctx, income.id, "Cannot reverse twice"));
  await perform({ transactionId: income.id }, "REFUND", "10.05", cash("-50.25"));
  await perform({ kind: "OPENING" }, "OPENING", "100.10", cash("-150.35"));
  const advance = await draft("TRAVEL_ADVANCE", "6.00");
  await post(advance);
  await perform({ transactionId: advance.id }, "ADVANCE_RETURN", "5.25", cash("-151.10"));
  await perform(
    {
      transactionId: (await db.reimbursement.findUniqueOrThrow({ where: { id: claim.id } }))
        .transactionId,
    },
    "REPAYMENT",
    "20.05",
    cash("-131.05"),
    "20.05",
  );
  assert.equal(
    (await db.reimbursement.findUniqueOrThrow({ where: { id: claim.id } })).status,
    "APPROVED",
  );
  await post(await draft("REIMBURSEMENT_PAYMENT", "20.05", { claimId: claim.id }));
  assert.equal((await readBooks(organizationId)).summary.liabilities, "0.00");
  console.log("PASS fresh payment after returned reimbursement");
  phase = "return guard";
  const paidIncome = await load({ transactionId: income.id });
  const checkCounter = () =>
    db.journalReturnLimit.findUniqueOrThrow({ where: { originalId: paidIncome.id } });
  assert.equal((await checkCounter()).used.toFixed(2), "50.25");
  await assert.rejects(
    db.$transaction(async (tx) => {
      const h = await tx.journal.create({
        data: {
          organizationId,
          reference: "overrun",
          sequence: 200,
          sourceKey: "overrun",
          status: "BUILDING",
          description: "Overrun probe",
          createdBy: userId,
          approvedBy: userId,
          metadata: {},
          digest: "0".repeat(64),
          postingDate: new Date(),
          kind: "RETURN",
          returnOf: paidIncome.id,
          returnMode: "REFUND",
          returnAmount: "0.01",
        },
      });
      for (const l of paidIncome.lines)
        await tx.journalLine.create({
          data: {
            organizationId,
            journalId: h.id,
            accountId: l.accountId,
            position: l.position,
            description: "overrun",
            debit: l.credit.gt(0) ? "0.01" : "0",
            credit: l.debit.gt(0) ? "0.01" : "0",
          },
        });
      await tx.journal.update({ where: { id: h.id }, data: { status: "POSTED" } });
    }),
    /Return exceeds original amount/,
  );
  assert.equal((await checkCounter()).used.toFixed(2), "50.25");
  console.log(
    "PASS PostgreSQL independently rejects an additional paisa and rolls back its counter",
  );
  phase = "projections";
  const refund = async (originalId, amount) =>
    recordReturn(officer, {
      originalId,
      mode: "REFUND",
      amount,
      evidence: randomUUID(),
      reason: "Verified credit note",
    });
  const sponsorTx = await db.transaction.findFirstOrThrow({
    where: { linkedSponsorshipId: pledge.id },
  });
  await refund((await load({ transactionId: sponsorTx.id })).id, "3.10");
  assert.equal(
    (await db.sponsorship.findUniqueOrThrow({ where: { id: pledge.id } })).receivedAmount.toFixed(
      2,
    ),
    "16.90",
  );
  assert.ok((await readBooks(organizationId)).complete);
  const purchase = await draft("EXPENSE", "7.50", linked);
  await post(purchase);
  await refund((await load({ transactionId: purchase.id })).id, "3.20");
  assert.equal(
    (
      await db.budgetCategory.findUniqueOrThrow({ where: { id: category.id } })
    ).remainingAmount.toFixed(2),
    "7.70",
  );
  assert.ok((await readBooks(organizationId)).complete);
  console.log("PASS partial refunds reconcile event budget and sponsorship receipts");
  phase = "transfer";
  const transfer = await db.transaction.findFirstOrThrow({
    where: { organizationId, type: "TRANSFER", destinationId: b.id },
  });
  const originalTransfer = await load({ transactionId: transfer.id });
  const transferInput = {
    originalId: originalTransfer.id,
    mode: "PARTIAL",
    amount: "5.10",
    reason: "Correcting transfer amount",
    evidence: randomUUID(),
  };
  const concurrent = await Promise.allSettled([
    recordReturn(officer, transferInput),
    recordReturn(officer, transferInput),
  ]);
  assert.equal(concurrent.filter((r) => r.status === "fulfilled").length, 1);
  const afterTransfer = await readBooks(organizationId);
  assert.ok(afterTransfer.complete);
  assert.equal(afterTransfer.trial.find((a) => a.treasuryId === b.id).balance, "19.90");
  console.log(
    "PASS concurrent identical evidence accepted once and transfer destination reconciled",
  );
  phase = "repayment rollback";
  const paidClaim = await db.reimbursement.findUniqueOrThrow({ where: { id: claim.id } });
  const paymentJournal = await load({ transactionId: paidClaim.transactionId });
  const beforeBooks = await readBooks(organizationId);
  // Only in this disposable cluster. The audit must be part of the posting transaction.
  await db.$executeRaw`CREATE FUNCTION test_return_audit() RETURNS trigger LANGUAGE plpgsql AS $body$
    BEGIN
      IF NEW.action='JOURNAL_REPAYMENT' THEN RAISE EXCEPTION 'fixture repayment rejection'; END IF;
      RETURN NEW;
    END; $body$`;
  await db.$executeRaw`CREATE TRIGGER test_return_failure BEFORE INSERT ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION test_return_audit()`;
  await assert.rejects(
    recordReturn(officer, {
      originalId: paymentJournal.id,
      mode: "REPAYMENT",
      amount: "20.05",
      reason: "Confirmed statement credit",
      evidence: randomUUID(),
    }),
    /fixture repayment rejection/,
  );
  assert.deepEqual(
    await db.reimbursement.findUniqueOrThrow({ where: { id: claim.id } }),
    paidClaim,
  );
  assert.equal(await db.journal.count({ where: { returnOf: paymentJournal.id } }), 0);
  assert.equal(await db.journalReturnLimit.count({ where: { originalId: paymentJournal.id } }), 0);
  const afterFailure = await readBooks(organizationId);
  assert.ok(afterFailure.complete);
  assert.deepEqual(afterFailure.summary, beforeBooks.summary);
  console.log("PASS failed repayment audit rolls back journal, cap, payable and settlement state");
}
verify()
  .then(() => process.exit(0))
  .catch((e) => {
    console.log(
      "FAIL",
      phase,
      e.code || e.name,
      e.meta?.code || "",
      e.stack
        ?.split("\n")
        .find((l) => l.includes("accounting.cjs"))
        ?.match(/cjs:\d+/)?.[0],
    );
    process.exit(1);
  });
