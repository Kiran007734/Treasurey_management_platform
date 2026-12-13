import assert from "node:assert/strict";
import test from "node:test";
import { emailTemplate, sendWithResend } from "@/server/notifications/email.service";

test("authentication email templates preserve their delivery purpose", () => {
  const input = {
    organizationName: "FLOW Treasury",
    recipientName: "Treasurer",
    title: "Verify your FLOW email",
    body: "Verify your primary email address before signing in.",
    actionUrl: "https://flow.example.test/verify-email?token=opaque",
  };

  assert.equal(emailTemplate("EMAIL_VERIFICATION", input).template, "EMAIL_VERIFICATION");
  assert.equal(emailTemplate("PASSWORD_RESET", { ...input, title: "Reset your FLOW password" }).template, "PASSWORD_RESET");
});

test("email transport requires a sender and uses the queue ID for provider retries", async () => {
  const input = { queueId: "test-queue-id", to: "recipient@example.test", from: "sender@example.test", subject: "Test", html: "<p>Test</p>" };
  let calls = 0;
  const transport: typeof fetch = async (_url, options) => {
    calls += 1;
    assert.equal(new Headers(options?.headers).get("idempotency-key"), "flow-email/test-queue-id");
    return Response.json({ id: "provider-message-id" });
  };
  await assert.rejects(sendWithResend({ ...input, from: undefined }, "test-key", transport));
  assert.equal(calls, 0);
  assert.equal((await sendWithResend(input, "test-key", transport)).providerId, "provider-message-id");
  assert.equal((await sendWithResend(input, "test-key", transport)).providerId, "provider-message-id");
  assert.equal(calls, 2);
  await assert.rejects(sendWithResend(input, "test-key", async () => Response.json({})));
});
