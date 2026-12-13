import { recordFailure } from "../monitoring/signals";
import { createTransport } from "nodemailer";
import { sendWithResend } from "./email.service";

// The local runner binds both the app and SMTP capture service to loopback.
function localCaptureEnabled() {
  return (
    process.env.FLOW_EMAIL_TRANSPORT === "local-smtp" &&
    process.env.FLOW_ENVIRONMENT === "local" &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(process.env.NEXT_PUBLIC_APP_URL ?? "")
  );
}

export function emailTransportConfigured() {
  return process.env.FLOW_EMAIL_TRANSPORT === "local-smtp"
    ? localCaptureEnabled()
    : Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

export async function sendQueuedEmail(input: Parameters<typeof sendWithResend>[0]) {
  try { return await send(input); } catch (error) { recordFailure("email"); throw error; }
}

async function send(input: Parameters<typeof sendWithResend>[0]) {
  if (process.env.FLOW_EMAIL_TRANSPORT !== "local-smtp") return sendWithResend(input);
  if (!localCaptureEnabled()) throw new Error("Local SMTP requires the local FLOW origin.");
  const port = Number(process.env.FLOW_LOCAL_SMTP_PORT || 1025);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid local SMTP port.");
  const smtp = createTransport({
    host: "127.0.0.1",
    port,
    secure: false,
    connectionTimeout: 5000,
    socketTimeout: 10000,
  });
  const receipt = await smtp.sendMail({
    ...input,
    from: "FLOW <flow@localhost.invalid>",
    messageId: "<" + input.queueId + "@localhost.invalid>",
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  if (!receipt.accepted.length) throw new Error("Local SMTP did not accept the message.");
  return { providerId: receipt.messageId };
}
