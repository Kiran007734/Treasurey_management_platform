import { legacyIdentity } from "./legacy-identity.mjs";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { verifyRoleWorkflows } from "./role-workflows.mjs";

export async function verifyLocalWorkflows({
  db,
  origin,
  useRedis,
  fixtureBackup,
  workerSecret,
  stage,
}) {
  const post = (path, body, headers = {}) =>
    fetch(origin + path, {
      method: "POST",
      headers: { origin, "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      redirect: "manual",
    });
  async function ok(response, allowed = [200]) {
    if (!allowed.includes(response.status))
      throw Object.assign(new Error(), { safeDetail: "HTTP " + response.status });
    return response;
  }
  const work = async (action, body = {}) =>
    (
      await (
        await ok(await post("/api/jobs/" + action, body, { "x-flow-worker-secret": workerSecret }))
      ).json()
    ).data;
  stage("Redis heartbeat round trip");
  if (useRedis) {
    await work("heartbeat");
    const health = (await (await fetch(origin + "/api/health/readiness")).json()).data;
    assert.equal(health.checks.worker, true);
    assert.equal(health.checks.rateLimit, true);
    console.log("PASS Redis heartbeat write, read and rate-limit readiness");
  } else console.log("SKIP live Redis heartbeat");

  const email = "flow-ui@example.invalid"; // Existing browser fixture, restricted to this isolated cluster.
  const password = randomBytes(28).toString("hex");
  const nextPassword = randomBytes(28).toString("hex");
  const auth = (path, body, cookie = "") => post("/api/auth/" + path, body, { cookie });
  const cookieOf = (response) =>
    response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
  const session = async (cookie) =>
    (await (await fetch(origin + "/api/auth/get-session", { headers: { cookie } })).json())?.user
      ?.id;
  async function queuedLink(template) {
    const mail = await db.emailQueue.findFirstOrThrow({
      where: { template, email },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(mail.status, "QUEUED");
    const url = new URL(mail.payload.actionUrl);
    assert.equal(url.origin === origin, true);
    return url;
  }
  stage("Existing unverified Better Auth identity");
  const actor = await legacyIdentity(db,email,password,false);
  assert.equal(actor.emailVerified, false);
  await ok(await auth("sign-in/email", { email, password }), [403]);
  stage("Better Auth verification callback");
  await ok(await fetch(await queuedLink("EMAIL_VERIFICATION"), { redirect: "manual" }), [200, 302]);
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: actor.id } })).emailVerified, true);
  stage("Better Auth sign-in and persisted session");
  const cookie = cookieOf(await ok(await auth("sign-in/email", { email, password })));
  assert.equal((await session(cookie)) === actor.id, true);
  stage("Better Auth reset callback");
  await ok(await auth("request-password-reset", { email, redirectTo: origin + "/reset-password" }));
  const reset = await ok(
    await fetch(await queuedLink("PASSWORD_RESET"), { redirect: "manual" }),
    [302],
  );
  const callback = new URL(reset.headers.get("location"), origin);
  assert.equal(callback.origin === origin && callback.pathname === "/reset-password", true);
  const token = callback.searchParams.get("token");
  assert.ok(token);
  await ok(await auth("reset-password", { token, newPassword: nextPassword }));
  await ok(await auth("reset-password", { token, newPassword: nextPassword }), [400]);
  assert.equal(await session(cookie), undefined);
  await ok(await auth("sign-in/email", { email, password }), [401]);
  const newCookie = cookieOf(
    await ok(await auth("sign-in/email", { email, password: nextPassword })),
  );
  await ok(await auth("sign-out", {}, newCookie));
  assert.equal(await session(newCookie), undefined);
  console.log(
    "PASS existing identity, email verification gate and callback, sign-in, session, password reset, token reuse rejection, session revocation and logout",
  );
  stage("Better Auth authenticator enrollment");
  const signIn = () => auth("sign-in/email", { email, password: nextPassword }).then((r) => ok(r));
  const enrollmentCookie = cookieOf(await signIn());
  const setup = await (
    await ok(await auth("two-factor/enable", { password: nextPassword }, enrollmentCookie))
  ).json();
  const secret = new URL(setup.totpURI).searchParams.get("secret");
  const code = await createOTP(base32.decode(secret)).totp();
  await ok(await auth("two-factor/verify-totp", { code }, enrollmentCookie));
  stage("Better Auth pending challenge and backup code");
  const challenge = await signIn();
  assert.equal((await challenge.json()).twoFactorRedirect, true);
  const pendingCookie = cookieOf(challenge);
  assert.equal(await session(pendingCookie), undefined);
  const verified = await ok(
    await auth("two-factor/verify-backup-code", { code: setup.backupCodes[0] }, pendingCookie),
  );
  assert.equal((await session(cookieOf(verified))) === actor.id, true);
  const replay = await signIn();
  await ok(
    await auth("two-factor/verify-backup-code", { code: setup.backupCodes[0] }, cookieOf(replay)),
    [401, 400],
  );
  console.log(
    "PASS real MFA enrollment, pending challenge isolation, recovery-code sign-in and single-use enforcement",
  );

  stage("isolated scheduler fixtures");
  const organization = await db.organization.create({
    data: {
      name: "Scheduler fixture",
      slug: "scheduler-fixture",
      institution: "Local fixture",
      contactEmail: email,
      status: "ACTIVE",
    },
  });
  const organizationId = organization.id;
  stage("authenticated FLOW workspace selection");
  const member = await db.membership.create({ data: { organizationId, userId: actor.id, role: "MEMBER" } });
  const verifiedCookie = cookieOf(verified);
  const csrf = (await (await ok(await fetch(origin + "/api/auth/csrf", { headers: { cookie: verifiedCookie } }))).json()).data.token;
  const portal = await ok(await post("/api/auth/portal", { portal: "member", membershipId: member.id }, { cookie: verifiedCookie, "x-csrf-token": csrf }));
  const workspaceCookie = verifiedCookie + "; " + cookieOf(portal);
  const profile = (await (await ok(await fetch(origin + "/api/profile", { headers: { cookie: workspaceCookie } }))).json()).data;
  assert.equal(profile.workspace.role, "MEMBER");
  assert.equal(profile.security.mfaVerifiedForSession, true);
  await ok(await post("/api/auth/portal", { portal: "platform-admin" }, { cookie: workspaceCookie, "x-csrf-token": csrf }), [403]);
  console.log("PASS authenticated Member portal, CSRF-protected selection, persisted role and Platform Admin denial");
  stage("isolated scheduler fixtures");
  const reviewer = await db.user.create({
    data: { name: "Fixture reviewer", email: randomUUID() + "@example.invalid" },
  });
  await db.membership.create({ data: { organizationId, userId: reviewer.id, role: "TREASURER" } });
  const old = new Date(Date.now() - 8 * 86400_000);
  const account = await db.treasuryAccount.create({ data: { organizationId, name: "Fixture" } });
  await db.transaction.create({
    data: {
      organizationId,
      accountId: account.id,
      createdBy: actor.id,
      amount: "5",
      type: "EXPENSE",
      status: "SUBMITTED",
      submittedAt: old,
      category: "Fixture",
      description: "Fixture",
      referenceNumber: "fixture",
    },
  });
  const budget = await db.budget.create({
    data: {
      organizationId,
      name: "Fixture",
      createdBy: actor.id,
      scope: "ANNUAL",
      totalAllocated: "10",
      startDate: old,
      endDate: new Date(),
    },
  });
  await db.budgetCategory.create({
    data: {
      organizationId,
      budgetId: budget.id,
      category: "Fixture",
      allocatedAmount: "10",
      spentAmount: "9",
      remainingAmount: "1",
    },
  });
  const sponsor = await db.sponsor.create({ data: { organizationId, name: "Fixture" } });
  const pledge = await db.sponsorship.create({
    data: { organizationId, sponsorId: sponsor.id, committedAmount: "10", pendingAmount: "10" },
  });
  await db.sponsorshipInstallment.create({
    data: { organizationId, sponsorshipId: pledge.id, amount: "10", dueDate: old },
  });
  const expired = await db.sessionRecord.create({
    data: { organizationId, userId: actor.id, clerkSessionId: randomUUID(), expiresAt: old },
  });
  const report = await db.report.create({
    data: {
      organizationId,
      name: "Fixture",
      reportType: "CASH_FLOW",
      generatedBy: actor.id,
      parameters: {},
    },
  });
  const exportRow = await db.reportExport.create({
    data: {
      organizationId,
      reportId: report.id,
      exportedBy: actor.id,
      reason: "Fixture",
      watermarkId: randomUUID(),
      fileUrl:
        origin + "/fixture?X-Amz-Date=20000101T000000Z&X-Amz-Expires=60&X-Amz-Signature=fixture",
    },
  });
  await db.scheduledReport.create({
    data: {
      organizationId,
      name: "Due fixture",
      reportType: "CASH_FLOW",
      format: "CSV",
      frequency: "DAILY",
      recipients: [],
      filters: {},
      createdBy: actor.id,
      nextRunAt: old,
    },
  });
  stage("overlapping scheduler requests");
  const scheduled = await Promise.all([work("scheduler"), work("scheduler"), work("scheduler")]);
  const count = scheduled.reduce((sum, result) => sum + result.created.length, 0);
  assert.equal(count, scheduled[0].tasks.length);
  assert.equal(count, await db.schedulerRun.count({ where: { organizationId } }));
  assert.equal((await work("scheduler")).created.length, 0);
  console.log(
    "PASS three overlapping HTTP scheduler calls and a replay, one persisted job per due window",
  );

  // Exercise daily tasks even if the live clock is before today's scheduling window.
  const types = {
    DAILY_SNAPSHOT: "SNAPSHOT",
    APPROVAL_REMINDER: "REMINDER",
    BUDGET_CHECK: "REMINDER",
    SPONSOR_REMINDER: "REMINDER",
    EXPORT_CLEANUP: "CLEANUP",
    BACKUP_VERIFY: "CLEANUP",
    WEEKLY_ANALYTICS: "AI_ANALYSIS",
  };
  for (const [task, type] of Object.entries(types)) {
    if (scheduled[0].tasks.includes(task)) continue;
    const run = await db.schedulerRun.create({
      data: { organizationId, task, scheduledFor: new Date() },
    });
    const job = await db.job.create({
      data: { organizationId, type, payload: { schedulerRunId: run.id } },
    });
    await db.schedulerRun.update({ where: { id: run.id }, data: { jobId: job.id } });
  }
  stage("concurrent worker claims");
  const unique = await db.job.create({
    data: { organizationId, type: "SCHEDULED_REPORT", priority: "CRITICAL", payload: {} },
  });
  await Promise.all(Array.from({ length: 4 }, () => work("worker", { limit: 1 })));
  const claimed = await db.job.findUniqueOrThrow({ where: { id: unique.id } });
  assert.equal(claimed.status, "SUCCEEDED");
  assert.equal(claimed.attempts, 1);
  await work("worker", { limit: 50 });
  assert.equal(await db.job.count({ where: { type: "REPORT", organizationId } }), 1);
  assert.equal(await db.dashboardSnapshot.count({ where: { organizationId } }), 1);
  assert.equal(await db.featureSnapshot.count({ where: { organizationId } }), 1);
  assert.equal(await db.notification.count({ where: { organizationId, userId: reviewer.id } }), 2);
  assert.equal(await db.budgetAlert.count({ where: { organizationId } }), 1);
  assert.ok((await db.sessionRecord.findUniqueOrThrow({ where: { id: expired.id } })).revokedAt);
  assert.equal(
    (await db.reportExport.findUniqueOrThrow({ where: { id: exportRow.id } })).fileUrl,
    origin + "/fixture",
  );
  assert.equal(
    (await db.schedulerRun.findFirstOrThrow({ where: { organizationId, task: "BACKUP_VERIFY" } }))
      .status,
    "RETRYING",
  );
  const backup = await db.backupSnapshot.create({
    data: {
      scope: "DATABASE",
      status: "COMPLETED",
      storageKey: "checksum",
      encrypted: true,
      sizeBytes: fixtureBackup.length,
      checksum: createHash("sha256").update(fixtureBackup).digest("hex"),
    },
  });
  console.log(
    "PASS persisted snapshots, analytics, budget alert, both reminder types, expired session/link cleanup, one export dispatch and missing-backup failure",
  );

  stage("retry backoff and terminal failure");
  const notification = await db.emailQueue.create({ data: { organizationId, userId: actor.id, email, template: "SECURITY_ALERT", payload: { title: "Local notification", body: "Fixture", actionUrl: "/dashboard/security" }, maxAttempts: 2 } });
  const failure = await db.job.create({
    data: { organizationId, type: "EMAIL", priority: "CRITICAL", payload: { emailQueueId: notification.id }, maxAttempts: 2 },
  });
  const batch = await work("worker", { limit: 1 });
  assert.ok(batch.durationMs >= 0);
  assert.deepEqual(Object.keys(batch.results[0]).sort(), ["attempts","id","status","type"]);
  const first = await db.job.findUniqueOrThrow({ where: { id: failure.id } });
  assert.equal(first.status, "RETRYING");
  assert.equal(first.attempts, 1);
  assert.ok(first.availableAt > new Date());
  assert.equal(+(await db.emailQueue.findUniqueOrThrow({where:{id:notification.id}})).nextAttemptAt,+first.availableAt);
  await work("worker", { limit: 1 });
  assert.equal((await db.job.findUniqueOrThrow({ where: { id: failure.id } })).attempts, 1);
  await sleep(Math.max(0, +first.availableAt - Date.now() + 20));
  await work("worker", { limit: 1 });
  const dead = await db.job.findUniqueOrThrow({ where: { id: failure.id } });
  assert.equal(dead.status, "DEAD");
  assert.equal(dead.attempts, 2);
  const deadEmail = await db.emailQueue.findUniqueOrThrow({ where: { id: notification.id } });
  assert.equal(deadEmail.status, "DEAD");
  assert.equal(deadEmail.attempts, 2);
  assert.equal(await db.emailQueue.count({ where: { deliveredAt: { not: null } } }), 0);
  console.log(
    "PASS real retry delay, no early claim, second attempt dead-lettered, no false email delivery",
  );
  stage("backup retry reads fixture bytes and verifies checksum");
  const backupRun = await db.schedulerRun.findFirstOrThrow({where:{organizationId,task:"BACKUP_VERIFY"}});
  const pending = await db.job.findUniqueOrThrow({where:{id:backupRun.jobId}});
  await sleep(Math.max(0, +pending.availableAt - Date.now() + 20));
  await work("worker", { limit: 50 });
  assert.equal(
    (await db.backupSnapshot.findUniqueOrThrow({ where: { id: backup.id } })).status,
    "VERIFIED",
  );
  const run = await db.schedulerRun.findFirstOrThrow({
    where: { organizationId, task: "BACKUP_VERIFY" },
  });
  assert.equal(run.status, "SUCCEEDED");
  assert.equal((await db.job.findUniqueOrThrow({ where: { id: run.jobId } })).attempts, 2);
  console.log(
    "PASS retry succeeded after backup became available, verified stored checksum with local HTTP fixture",
  );
  if (process.env.FLOW_WORKER_ONLY === "true") return;
  await verifyRoleWorkflows({ db, origin, organizationId, accountId: account.id, stage,
    member: { cookie: workspaceCookie, csrf, userId: actor.id } });
}
