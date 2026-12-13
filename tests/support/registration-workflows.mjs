import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { SMTPServer } from "smtp-server";
import { simpleParser } from "mailparser";
import { chromium } from "@playwright/test";
import { setTimeout as delay } from "node:timers/promises";

export async function verifyRegistration({ db, origin, env, stage }) {
  const approval = env.FLOW_REGISTRATION_APPROVAL_EMAIL;
  const messages = new Map();
  const resetLinks = new Map();
  const smtp = new SMTPServer({
    disabledCommands: ["AUTH", "STARTTLS"],
    onData(stream, session, done) {
      simpleParser(stream).then(
        (msg) => {
          const code = String(msg.html).match(/<strong>(\d{6})<\/strong>/)?.[1];
          if (code) messages.set(session.envelope.rcptTo[0].address, code);
          if (msg.subject?.startsWith("Reset your FLOW password")) {
            const link = String(msg.html).match(/href="([^"]+)"/)?.[1];
            if (link)
              resetLinks.set(session.envelope.rcptTo[0].address, link.replaceAll("&amp;", "&"));
          }
          done();
        },
        () => done(new Error("Test capture failed")),
      );
    },
  });
  await new Promise((resolve, reject) =>
    smtp.once("error", reject).listen(Number(env.FLOW_LOCAL_SMTP_PORT), "127.0.0.1", resolve),
  );
  let browser;
  try {
    const org = await db.organization.create({
      data: {
        id: env.FLOW_REGISTRATION_ORG_ID,
        name: "Registration fixture",
        slug: "registration-fixture",
        status: "ACTIVE",
        institution: "Fixture",
        contactEmail: approval,
      },
    });
    const email = randomUUID() + "@example.invalid",
      password = randomBytes(24).toString("hex");
    const call = async (path, data, cookie = "") =>
      fetch(origin + "/api/auth/" + path, {
        method: "POST",
        headers: { origin, "content-type": "application/json", cookie },
        body: JSON.stringify(data),
      });
    stage("registration Chromium form and personal SMTP delivery");
    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(origin + "/sign-up");
    await page.getByLabel("Full name").fill("Registration Fixture");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Confirm password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/verify-email");
    const [entry] = await page.context().cookies(origin + "/api/auth/registration");
    const binding = (await page.context().cookies()).find((c) => c.name === "flow_registration");
    assert.ok(entry && binding?.httpOnly);
    const cookie = binding.name + "=" + binding.value;
    const send = (data) => call("registration", data, cookie);
    const verify = (stage, code) => send({ action: "verify", stage, code });
    const personal = messages.get(email);
    assert.ok(personal && !messages.has(approval));
    const row = await db.pendingRegistration.findFirstOrThrow({ where: { email } });
    assert.equal(row.expiresAt - row.sentAt, 300000);
    assert.equal(row.codeHash.length, 64);
    assert.equal(await db.user.count({ where: { email } }), 0);
    stage("wrong, expired, premature and replayed registration codes");
    assert.equal((await send({ action: "resend", stage: "personal" })).status, 429);
    assert.equal((await verify("approval", personal)).status, 400);
    const wrong = (code) => (code === "000000" ? "000001" : "000000");
    assert.equal((await verify("personal", wrong(personal))).status, 400);
    await db.pendingRegistration.update({
      where: { id: row.id },
      data: { expiresAt: new Date(0), sentAt: new Date(0) },
    });
    assert.equal((await verify("personal", personal)).status, 400);
    assert.equal((await send({ action: "resend", stage: "personal" })).status, 200);
    const renewed = messages.get(email);
    if (personal !== renewed) assert.equal((await verify("personal", personal)).status, 400);
    await page.getByLabel("Six-digit code").fill(renewed);
    await page.getByRole("button", { name: "Verify code" }).click();
    await page.waitForURL("**/registration-approval");
    assert.equal(await db.user.count({ where: { email } }), 0);
    assert.equal((await verify("personal", renewed)).status, 400);
    const previousCentral = messages.get(approval);
    const approvalRow = await db.pendingRegistration.findUniqueOrThrow({ where: { id: row.id } });
    assert.equal(approvalRow.expiresAt - approvalRow.sentAt, 300000);
    await db.pendingRegistration.update({
      where: { id: row.id },
      data: { expiresAt: new Date(0), sentAt: new Date(0) },
    });
    assert.equal((await verify("approval", previousCentral)).status, 400);
    assert.equal((await send({ action: "resend", stage: "approval" })).status, 200);
    const central = messages.get(approval);
    assert.ok(central);
    assert.equal((await verify("approval", wrong(central))).status, 400);
    stage("central approval, automatic Member dashboard and password-only login");
    await page.getByLabel("Six-digit code").fill(central);
    await page.getByRole("button", { name: "Verify code" }).click();
    await page.waitForURL("**/dashboard", { timeout: 20000 });
    assert.equal((await verify("approval", central)).status, 400);
    const user = await db.user.findUniqueOrThrow({
      where: { email },
      include: { memberships: true, platformAdminGrant: true },
    });
    assert.equal(user.emailVerified, true);
    assert.equal(user.platformAdminGrant, null);
    assert.deepEqual(
      user.memberships.map((m) => [m.organizationId, m.role]),
      [[org.id, "MEMBER"]],
    );
    await page.context().clearCookies();
    await page.goto(origin + "/sign-in");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByLabel("Remember me").check();
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard", { timeout: 20000 });
    assert.ok(
      (await page.context().cookies()).some(
        (c) => c.name.includes("session_token") && c.expires > Date.now() / 1000,
      ),
    );
    console.log(
      "PASS Chromium two-stage signup, separate SMTP recipients, expiry, wrong-stage and replay rejection, Member dashboard and remembered password login",
    );
    stage("duplicate email and simultaneous approval submissions");
    // Allow the actual per-address cooldown to expire before registering the same address.
    await delay(61000);
    const duplicate = await call("registration", {
      action: "start",
      email,
      password: randomBytes(24).toString("hex"),
      name: "Duplicate fixture",
    });
    assert.equal(duplicate.status, 200);
    const duplicateCookie = duplicate.headers.getSetCookie()[0].split(";")[0];
    const submit = (stage, code) =>
      call("registration", { action: "verify", stage, code }, duplicateCookie);
    assert.equal((await submit("personal", messages.get(email))).status, 200);
    const outcomes = await Promise.all([
      submit("approval", messages.get(approval)),
      submit("approval", messages.get(approval)),
    ]);
    assert.deepEqual(
      outcomes.map((r) => r.status),
      [400, 400],
    );
    assert.equal(await db.user.count({ where: { email } }), 1);
    assert.equal((await call("sign-in/email", { email, password })).status, 200);
    stage("attempt limit and public registration input restrictions");
    const other = randomUUID() + "@example.invalid";
    const start = { action: "start", email: other, name: "Attempts fixture", password };
    assert.equal((await call("registration", { ...start, role: "PRESIDENT" })).status, 400);
    const native = await call("sign-up/email", { email: other, name: "Fixture", password });
    assert.ok(native.status >= 400 && native.status < 500);
    const attempt = await call("registration", start);
    assert.equal(attempt.status, 200);
    const otherCookie = attempt.headers.getSetCookie()[0].split(";")[0];
    const otherCode = messages.get(other);
    for (let i = 0; i < 5; i++)
      assert.equal(
        (
          await call(
            "registration",
            { action: "verify", stage: "personal", code: wrong(otherCode) },
            otherCookie,
          )
        ).status,
        400,
      );
    assert.equal(
      (
        await call(
          "registration",
          { action: "verify", stage: "personal", code: otherCode },
          otherCookie,
        )
      ).status,
      400,
    );
    assert.equal(await db.user.count({ where: { email: other } }), 0);
    stage("simultaneous first-time activation");
    const racing = randomUUID() + "@example.invalid";
    const begin = await call("registration", { ...start, email: racing });
    assert.equal(begin.status, 200);
    const bindingCookie = begin.headers.getSetCookie()[0].split(";")[0];
    const raceVerify = (stage, code) =>
      call("registration", { action: "verify", stage, code }, bindingCookie);
    assert.equal((await raceVerify("personal", messages.get(racing))).status, 200);
    const submissions = await Promise.all([
      raceVerify("approval", messages.get(approval)),
      raceVerify("approval", messages.get(approval)),
    ]);
    assert.deepEqual(submissions.map((r) => r.status).sort(), [200, 400]);
    const activated = await db.user.findUniqueOrThrow({ where: { email: racing } });
    assert.equal(await db.membership.count({ where: { userId: activated.id } }), 1);
    console.log(
      "PASS concurrent first-time approval created one user, one membership and one successful response",
    );
    console.log(
      "PASS duplicate email preserves original password, concurrent duplicate approvals denied, attempts capped, public role and native signup rejected",
    );
    stage("password reset via local SMTP and actual worker");
    const requestReset = await call("request-password-reset", {
      email,
      redirectTo: origin + "/reset-password",
    });
    assert.ok(requestReset.ok);
    const batch = await fetch(origin + "/api/jobs/worker", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-flow-worker-secret": env.FLOW_WORKER_SECRET,
      },
      body: JSON.stringify({ limit: 50 }),
    });
    assert.ok(batch.ok);
    const link = new URL(resetLinks.get(email));
    assert.ok(link.origin === origin);
    await page.goto(link.href);
    const nextPassword = randomBytes(24).toString("hex");
    await page.getByLabel("New password", { exact: true }).fill(nextPassword);
    await page.getByLabel("Confirm password").fill(nextPassword);
    await page.getByRole("button", { name: "Set password" }).click();
    await page.waitForURL("**/sign-in");
    assert.equal((await call("sign-in/email", { email, password })).status, 401);
    assert.equal((await call("sign-in/email", { email, password: nextPassword })).status, 200);
    console.log(
      "PASS worker-delivered SMTP reset link, Chromium reset form and new password sign-in",
    );
  } finally {
    await browser?.close();
    await new Promise((resolve) => smtp.close(resolve));
  }
}
