import { legacyIdentity } from "./legacy-identity.mjs";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";

// Runs only against the private cluster and synthetic outbox allocated by test:isolated.
export async function verifyRoleWorkflows({
  db,
  origin,
  organizationId,
  runWorker,
  accountId,
  stage,
  member,
}) {
  async function request(path, { method = "GET", body, actor, statuses = [200], extra } = {}) {
    stage(method + " " + path.split("?")[0]);
    const send = () =>
      fetch(origin + path, {
        method,
        redirect: "manual",
        headers: {
          origin,
          "content-type": "application/json",
          cookie: actor?.cookie ?? "",
          "x-csrf-token": actor?.csrf ?? "",
          ...extra,
        },
        body: body && JSON.stringify(body),
      });
    let response = await send();
    if (response.status === 429) {
      console.log("Rate limit reached in isolated suite, waiting for the next request window");
      await response.body?.cancel();
      await sleep(61_000);
      response = await send();
    }
    if (!statuses.includes(response.status))
      throw Object.assign(new Error(), { safeDetail: "HTTP " + response.status });
    return response;
  }
  const cookies = (r) =>
    r.headers
      .getSetCookie()
      .map((v) => v.split(";")[0])
      .join("; ");
  const json = async (path, options) => (await (await request(path, options)).json()).data;
  async function provision(role, tenant) {
    const email = randomUUID() + "@example.invalid";
    const password = randomBytes(32).toString("hex");
    const auth = (action, body, actor) =>
      request("/api/auth/" + action, { method: "POST", body, actor });
    const { id:userId } = await legacyIdentity(db,email,password,true);
    if (role === "PLATFORM_ADMIN") await db.platformAdminGrant.create({ data: { userId } });
    else await db.membership.create({ data: { organizationId: tenant, userId, role } });
    const login = () => auth("sign-in/email", { email, password });
    const actor = { userId, cookie: cookies(await login()) };
    let recovery;
    if ((process.env.FLOW_GAPS==="true" && role==="CLUB_ADMIN") || ["PLATFORM_ADMIN", "PRESIDENT", "TREASURER", "FACULTY_COORDINATOR"].includes(role)) {
      const setup = await (await auth("two-factor/enable", { password }, actor)).json();
      if(process.env.FLOW_NAV_UI==="true")recovery=setup.backupCodes[1];
      const otp = createOTP(base32.decode(new URL(setup.totpURI).searchParams.get("secret")));
      await auth("two-factor/verify-totp", { code: await otp.totp() }, actor);
      const pending = await login();
      assert.equal((await pending.json()).twoFactorRedirect, true);
      actor.cookie = cookies(
        await auth(
          "two-factor/verify-backup-code",
          { code: setup.backupCodes[0] },
          { cookie: cookies(pending) },
        ),
      );
    }
    actor.csrf = (await json("/api/auth/csrf", { actor })).token;
    const selected = await auth(
      "portal",
      { portal: role.toLowerCase().replaceAll("_", "-") },
      actor,
    );
    assert.equal((await selected.json()).data.role, role);
    actor.cookie += "; " + cookies(selected);
    if (role === "PLATFORM_ADMIN") await json("/api/platform/organizations", { actor });
    else assert.equal((await json("/api/profile", { actor })).workspace.role, role);
    if(process.env.FLOW_NAV_UI==="true")return {email,password,recovery};
    return actor;
  }
  if(process.env.FLOW_GAPS==="true"&&process.env.FLOW_CLOSURE==="true"){
    const {verifyClosure}=await import("./frontend-closure.mjs");
    return verifyClosure({db,organizationId,origin,request,json,provision,stage,runWorker});
  }
  if(process.env.FLOW_GAPS==="true"){
    const {verifyGaps}=await import("./frontend-gaps.mjs");
    await verifyGaps({db,organizationId,origin,request,json,provision,stage});
    return;
  }
  if(process.env.FLOW_ROUTE_UI==="true"){
    const {verifyBoundaries}=await import("./route-boundaries.mjs");
    await verifyBoundaries({origin,stage,provision,organizationId});return;
  }
  if(process.env.FLOW_NAV_UI==="true"){
    const {verifyNavigation}=await import("./navigation.mjs");
    await verifyNavigation({origin,stage,provision,organizationId});return;
  }
  if(process.env.FLOW_CLUB_UI==="true"){
    const {verifyClub}=await import("./club-workflows.mjs");
    await verifyClub({db,origin,organizationId,stage,json,request,provision});return;
  }
  if(process.env.FLOW_BOOKS_UI==="true"){
    const actor=await provision("TREASURER",organizationId);
    const command=body=>json("/api/accounting",{actor,method:"POST",body});
    await command({action:"TREASURY",name:"Primary",accountType:"BANK_ACCOUNT"});
    const first=await json("/api/accounting",{actor});
    assert.equal(first.banks.length,1);
    assert.equal(first.register.length,0);
    const opening={action:"OPENING",bank:first.banks[0].id,amount:"1250.25",date:"2026-01-01",reason:"Verified test statement"};
    await command(opening);
    await request("/api/accounting",{actor,method:"POST",body:opening,statuses:[400,409,422]});
    const report=await json("/api/accounting",{actor});
    assert.ok(report.complete);
    assert.equal(report.summary.cash,"1250.25");
    assert.equal(report.summary.equity,"1250.25");
    await request("/api/accounting?organizationId="+randomUUID(),{actor,statuses:[403]});
    const platform=await provision("PLATFORM_ADMIN",organizationId);
    const audit=await json("/api/platform/integrity",{actor:platform});
    assert.equal(audit.rows[0].issues,0);
    await request("/api/platform/integrity",{actor,statuses:[403]});
    const {verifyPortalBrowsers}=await import("./portal-browsers.mjs");
    await verifyPortalBrowsers(origin,{TREASURER:actor,PLATFORM_ADMIN:platform});
    const {verifyReturns}=await import("./return-workflows.mjs");
    await verifyReturns({origin,actor,provision,organizationId,report,json,request,stage});
    console.log("PASS authenticated account creation, documented opening, repeat rejection and equity");
    return;
  }
  if (process.env.FLOW_CHECK_DOCUMENTS_ONLY === "true") {
    const actor = await provision("CLUB_ADMIN", organizationId);
    const document = await json("/api/documents", {
      actor, method: "POST", statuses: [201],
      body: { fileName: "scan-test.pdf", mimeType: "application/pdf", fileSize: 100, documentType: "GENERAL" },
    });
    const path = "/api/documents/" + document.id;
    const ticket = await json(path + "/upload", { actor, method: "POST" });
    assert.equal(new URL(ticket.uploadUrl).hostname, "127.0.0.1");
    const responses = await Promise.all([1, 2].map(() => request(path + "/upload", {
      actor, method: "PATCH", statuses: [200, 409],
    })));
    assert.ok(responses.some(response => response.status === 200));
    await request(path + "/download", { actor, statuses: [409] });
    stage("verifying one document pipeline after duplicate completion");
    const jobs = await db.job.findMany({ where: { organizationId } });
    assert.deepEqual(jobs.filter(job => job.payload.documentId === document.id).map(job => job.type).sort(),
      ["AI_ANALYSIS", "OCR", "VIRUS_SCAN"]);
    console.log("PASS authenticated upload ticket, concurrent completion, one scan pipeline and pending download denial");
    return;
  }
  const roles = { MEMBER: member };
  for (const role of [
    "TREASURER",
    "PRESIDENT",
    "SECRETARY",
    "CLUB_ADMIN",
    "FACULTY_COORDINATOR",
    "PLATFORM_ADMIN",
  ])
    roles[role] = await provision(role, organizationId);
  for(const [role,identity] of Object.entries(roles)){
    const allowed=!["SECRETARY","PLATFORM_ADMIN"].includes(role);
    const response=await request("/api/dues",{actor:identity,statuses:[allowed?200:403]});
    if(allowed){
      const access=(await response.json()).data;
      assert.equal(access.manage,role==="TREASURER");
      assert.equal(access.own,role==="MEMBER");
    }
    if(role!=="TREASURER")await request("/api/dues",{actor:identity,method:"POST",body:{},statuses:[403]});
  }
  console.log("PASS seven-role contribution permission matrix");
  console.log(
    "PASS seven distinct Better Auth identities, role selection and protected role reads",
  );
  const second = await provision("TREASURER", organizationId);
  const application = await json("/api/organizations", { method:"POST", actor:second, statuses:[201], body:{
    name:"Founder fixture", institution:"Fixture", city:"Local", expectedAnnualActivity:"small", startingFocus:"ledger",
  }});
  const founder = () => db.membership.findFirstOrThrow({where:{organizationId:application.id,userId:second.userId}});
  assert.equal((await founder()).role,"MEMBER");
  const decisionBody={organizationId:application.id,action:"VERIFY"};
  await request("/api/platform/organizations",{method:"PATCH",actor:member,body:decisionBody,statuses:[403]});
  await request("/api/platform/organizations",{method:"PATCH",actor:roles.PLATFORM_ADMIN,body:decisionBody});
  assert.equal((await founder()).role,"CLUB_ADMIN");
  console.log("PASS organization founder receives Club Admin only after authorized platform review");
  const other = await db.organization.create({
    data: {
      name: "Other fixture",
      slug: "other-fixture",
      institution: "Fixture",
      contactEmail: "flow-ui@example.invalid",
      status: "ACTIVE",
    },
  });
  const foreignAccount = await db.treasuryAccount.create({
    data: { organizationId: other.id, name: "Other account" },
  });
  const payload = {
    accountId,
    amount: "31.50",
    category: "Fixture",
    type: "REIMBURSEMENT_PAYMENT",
    description: "Local session workflow",
    referenceNumber: randomUUID(),
    transactionDate: new Date().toISOString(),
  };
  const actor = roles.TREASURER;
  const extra = { "idempotency-key": randomUUID() };
  const create = { actor, method: "POST", body: payload, extra };
  await request("/api/transactions", {
    ...create,
    body: { ...payload, accountId: foreignAccount.id },
    statuses: [404],
  });
  const tx = await json("/api/transactions", { ...create, statuses: [201] });
  assert.equal((await json("/api/transactions", create)).id, tx.id);
  const submit = (id) =>
    json("/api/transactions/" + id, { actor, method: "PATCH", body: { action: "SUBMIT" } });
  await submit(tx.id);
  const decision = {
    actor: second,
    method: "POST",
    body: { transactionId: tx.id, decision: "APPROVED" },
  };
  const attempts = await Promise.all(
    [1, 2].map(() => request("/api/approvals", { ...decision, statuses: [201, 400, 409, 422] })),
  );
  assert.equal(attempts.filter((r) => r.status === 201).length, 1);
  assert.equal(await db.transactionApproval.count({ where: { transactionId: tx.id } }), 1);
  const [entry] = await db.ledgerEntry.findMany({
    where: { transactionId: tx.id, organizationId },
  });
  assert.equal(entry.amount.toString(), "31.5");
  assert.equal(entry.entryType, "DEBIT");
  assert.equal(await db.ledgerEntry.count({ where: { transactionId: tx.id } }), 1);
  assert.equal(
    await db.notification.count({
      where: { userId: actor.userId, organizationId, resourceId: tx.id },
    }),
    1,
  );
  assert.ok(
    await db.auditLog.count({
      where: { resourceId: tx.id, action: "TRANSACTION_APPROVED", organizationId },
    }),
  );
  stage("authenticated notification stream");
  const controller = new AbortController();
  const stream = await fetch(origin + "/api/notifications/stream", {
    headers: { cookie: actor.cookie },
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
  });
  try {
    assert.equal(stream.status, 200);
    const reader = stream.body.getReader();
    const decoder = new TextDecoder();
    let event = "";
    while (!event.includes("\n\n")) {
      const chunk = await reader.read();
      assert.equal(chunk.done, false);
      event += decoder.decode(chunk.value, { stream: true });
    }
    const snapshot = JSON.parse(
      event
        .split("\n")
        .find((line) => line.startsWith("data: "))
        .slice(6),
    );
    assert.ok(snapshot.items.some((item) => item.resourceId === tx.id));
    assert.ok(
      snapshot.items.every(
        (item) => item.organizationId === organizationId && item.userId === actor.userId,
      ),
    );
  } finally {
    controller.abort();
  }
  const rejected = await json("/api/transactions", {
    ...create,
    extra: { "idempotency-key": randomUUID() },
    body: { ...payload, referenceNumber: randomUUID() },
    statuses: [201],
  });
  await submit(rejected.id);
  await json("/api/approvals", {
    ...decision,
    body: { transactionId: rejected.id, decision: "REJECTED", comment: "Missing required receipt" },
    statuses: [201],
  });
  assert.equal(
    (await db.transaction.findUniqueOrThrow({ where: { id: rejected.id } })).status,
    "REJECTED",
  );
  assert.equal(await db.ledgerEntry.count({ where: { transactionId: rejected.id } }), 0);
  console.log(
    "PASS transaction replay, foreign-account denial, competing approvals, rejection, ledger, audit and notification",
  );
  const claim = await json("/api/reimbursements", {
    actor: member,
    method: "POST",
    statuses: [201],
    body: {
      amount: payload.amount,
      category: "Fixture",
      description: "Local session workflow",
      expenseDate: payload.transactionDate,
    },
  });
  assert.equal(claim.approvalPlan.amountMinor, "3150");
  const claimPath = "/api/reimbursements/" + claim.reimbursement.id;
  await json(claimPath, { actor: second, method: "PATCH", body: { action: "APPROVE" } });
  await json(claimPath, { actor, method: "PATCH", body: { action: "PAY", transactionId: tx.id } });
  assert.equal(
    (await db.reimbursement.findUniqueOrThrow({ where: { id: claim.reimbursement.id } })).status,
    "PAID",
  );
  console.log(
    "PASS Member reimbursement submitted, approved and paid through separate authenticated sessions",
  );
  const budget = await json("/api/budgets", {
    actor: roles.CLUB_ADMIN,
    method: "POST",
    statuses: [201],
    body: {
      name: "Workflow budget",
      totalAllocated: "100",
      startDate: new Date(),
      endDate: new Date(Date.now() + 86400_000),
      categories: [{ category: "Fixture", allocatedAmount: "100" }],
    },
  });
  const category = await db.budgetCategory.findFirstOrThrow({
    where: { budgetId: budget.id, organizationId },
  });
  await json("/api/budgets/" + budget.id, {
    actor: roles.PRESIDENT,
    method: "PATCH",
    body: {
      action: "ADJUST",
      categoryId: category.id,
      newAmount: "110",
      reason: "Local authorized adjustment",
    },
  });
  assert.equal(
    (await db.budget.findUniqueOrThrow({ where: { id: budget.id } })).totalAllocated.toString(),
    "110",
  );
  assert.equal(
    await db.budgetAdjustment.count({
      where: { budgetId: budget.id, approvedBy: roles.PRESIDENT.userId },
    }),
    1,
  );
  console.log(
    "PASS Club Admin budget creation and President adjustment with persisted approval history",
  );
  stage("event finance, sponsorship commitments, document registration and reports");
  const admin = roles.CLUB_ADMIN;
  const event = await json("/api/events", { actor: admin, method:"POST", statuses:[201], body:{
    name:"Finance acceptance event", startDate:new Date(), endDate:new Date(Date.now()+86_400_000), budgetId:budget.id,
  }});
  const sponsor = await json("/api/sponsors", { actor:admin, method:"POST", statuses:[201], body:{name:"Acceptance sponsor"} });
  const sponsorship = await json("/api/sponsorships", { actor:admin, method:"POST", statuses:[201], body:{sponsorId:sponsor.id,eventId:event.id,committedAmount:"25.00"} });
  assert.equal(Number(sponsorship.pendingAmount),25);
  assert.equal((await json("/api/events/"+event.id+"/finance",{actor:admin})).eventId,event.id);
  const document = await json("/api/documents", {actor:admin,method:"POST",statuses:[201],body:{
    fileName:"acceptance.pdf",mimeType:"application/pdf",fileSize:100,documentType:"GENERAL",eventId:event.id,
  }});
  assert.equal(await db.documentVersion.count({where:{documentId:document.id,organizationId}}),1);
  assert.ok((await json("/api/reports/dashboard",{actor})).metrics);
  console.log("PASS event and budget association, sponsorship commitment, document version and dashboard report");
  stage("concurrent distinct postings to one treasury account");
  const previous = await db.ledgerEntry.findFirstOrThrow({
    where: { organizationId, accountId }, orderBy: { sequenceNumber: "desc" },
  });
  const ids = [];
  for (const amount of ["12.25", "9.75"]) {
    const income = await json("/api/transactions", {
      ...create, statuses: [201], extra: { "idempotency-key": randomUUID() },
      body: { ...payload, type: "INCOME", linkedEventId:event.id, amount, referenceNumber: randomUUID() },
    });
    await submit(income.id);
    ids.push(income.id);
  }
  await Promise.all(ids.map(transactionId => json("/api/approvals", {
    ...decision, statuses: [201], body: { transactionId, decision: "APPROVED" },
  })));
  const posted = await db.ledgerEntry.findMany({
    where: { organizationId, accountId, transactionId: { in: ids } },
    orderBy: { sequenceNumber: "asc" },
  });
  assert.equal(posted.length, 2);
  assert.equal(posted[1].sequenceNumber, posted[0].sequenceNumber + 1n);
  let balance = previous.balanceAfterEntry;
  for (const row of posted) {
    assert.equal(row.entryType, "CREDIT");
    assert.ok(row.runningBalance.equals(balance));
    balance = balance.plus(row.amount);
    assert.ok(row.balanceAfterEntry.equals(balance));
  }
  assert.ok(balance.equals(previous.balanceAfterEntry.plus(22)));
  assert.equal(await db.auditLog.count({
    where: { organizationId, resourceId: { in: ids }, action: "TRANSACTION_APPROVED" },
  }), 2);
  console.log("PASS concurrent income postings, sequential numbers and exact balance chain");
  stage("club dashboard balances");
  const overview=await json("/api/dashboard",{actor});
  stage("club dashboard totals");
  assert.equal(overview.metrics.totalIncome,"22.00");
  assert.equal(overview.metrics.totalExpenses,"31.50");
  assert.equal(overview.metrics.currentBalance,"-9.50");
  stage("two active club budgets");
  assert.equal(overview.metrics.budgetAllocated,"120.00");
  assert.equal(overview.metrics.budgetSpent,"9.00");
  assert.equal(overview.metrics.budgetUtilizationPercent,"8");
  stage("club account and linked event");
  assert.equal(overview.cashAccounts.find(a=>a.balance==="-9.50")?.balance,"-9.50");
  assert.equal(overview.eventFinances.find(e=>e.id===event.id)?.net,"22.00");
  const personal=await json("/api/dashboard",{actor:member});
  stage("member personal dashboard");
  assert.ok(personal.reimbursements.some(c=>c.id===claim.reimbursement.id));
  assert.ok(!personal.eventFinances && !personal.cashAccounts && !personal.transactions);
  assert.ok(Array.isArray(personal.updates));
  console.log("PASS club totals, allocated budget, linked event, account balances and Member isolation");
  stage("accounting journals and role checks");
  const accounting=await json("/api/accounting",{actor});
  assert.equal(accounting.complete,true);
  assert.equal(accounting.summary.cash,"-9.50");
  assert.equal(accounting.summary.expenses,"31.50");
  assert.equal(accounting.summary.income,"22.00");
  assert.equal(accounting.summary.liabilities,"0.00");
  assert.equal(accounting.summary.debit,accounting.summary.credit);
  assert.equal(accounting.summary.equity,accounting.summary.assets);
  assert.equal(accounting.audit.errors.length,0);
  await request("/api/accounting",{actor:member,statuses:[403]});
  await request("/api/accounting",{actor:roles.PRESIDENT,method:"POST",body:{action:"OPENING"},statuses:[403]});
  console.log("PASS authoritative cash, statements, reimbursement clearing, trial and permissions");

  stage("accounting chart and scope");
  const chart=(body)=>json("/api/accounting",{actor,method:"POST",body});
  const parent=await chart({action:"CREATE",code:"EXP",name:"Expenses",classification:"EXPENSE"});
  const child=await chart({action:"CREATE",code:"OPS",name:"Operating",classification:"EXPENSE",parentId:parent.id});
  await chart({action:"MAP",purpose:"VENDOR_PAYMENT",id:child.id});
  const after=await json("/api/accounting",{actor});
  assert.equal(after.mappings.find(m=>m.purpose==="VENDOR_PAYMENT").accountId,child.id);
  assert.deepEqual(after.summary,accounting.summary);
  await request("/api/accounting?organizationId="+other.id,{actor,statuses:[403]});
  const monitor=await json("/api/platform/integrity",{actor:roles.PLATFORM_ADMIN});
  assert.ok(monitor.rows.some(row=>row.id===organizationId && row.issues===0));
  assert.ok(monitor.rows.every(row=>!row.lines && !row.register && !row.summary));
  await request("/api/platform/integrity",{actor,statuses:[403]});
  console.log("PASS chart hierarchy, mapping, organization scope and platform count-only access");
  stage("approval rollback on audit failure");
  const rollback = await json("/api/transactions", {
    ...create, statuses: [201], extra: { "idempotency-key": randomUUID() },
    body: { ...payload, referenceNumber: randomUUID() },
  });
  await submit(rollback.id);
  const before = await db.transaction.findUniqueOrThrow({ where: { id: rollback.id } });
  stage("installing isolated audit failure fixture");
  // This suite owns a disposable PostgreSQL cluster. Fail only this fixture's audit insert.
  await db.$executeRaw`CREATE TABLE flow_test_audit_failure (target text PRIMARY KEY)`;
  await db.$executeRaw`INSERT INTO flow_test_audit_failure VALUES (${rollback.id})`;
  await db.$executeRaw`CREATE FUNCTION flow_test_audit_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
    BEGIN
      IF NEW.action = 'TRANSACTION_APPROVED' AND EXISTS (
        SELECT 1 FROM flow_test_audit_failure WHERE target = NEW."resourceId"
      ) THEN RAISE EXCEPTION 'fixture audit failure'; END IF;
      RETURN NEW;
    END; $guard$`;
  await db.$executeRaw`CREATE TRIGGER flow_test_guard BEFORE INSERT ON audit_logs
    FOR EACH ROW EXECUTE FUNCTION flow_test_audit_guard()`;
  await request("/api/approvals", {
    ...decision, statuses: [400, 500], body: { transactionId: rollback.id, decision: "APPROVED" },
  });
  assert.equal(await db.ledgerEntry.count({ where: { transactionId: rollback.id } }), 0);
  assert.equal(await db.transactionApproval.count({ where: { transactionId: rollback.id } }), 0);
  assert.deepEqual(await db.transaction.findUniqueOrThrow({ where: { id: rollback.id } }), before);
  assert.equal(await db.journal.count({where:{transactionId:rollback.id}}),0);
  console.log("PASS forced audit insert failure rolled back approval, transaction and ledger");

  if (process.env.FLOW_CHECK_PORTAL_BROWSERS === "true") {
    stage("authenticated Chromium dashboards");
    const { verifyPortalBrowsers } = await import("./portal-browsers.mjs");
    await verifyPortalBrowsers(origin, roles);
  }


}
