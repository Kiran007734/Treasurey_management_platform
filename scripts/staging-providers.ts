import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createInterface } from "node:readline/promises";
import {
  createPresignedS3Request,
  s3ConfigurationFromEnvironment,
} from "../src/server/storage/s3.service";
import { emailTemplate, sendWithResend } from "../src/server/notifications/email.service";

async function main() {
  const origin = process.env.FLOW_STAGING_ORIGIN;
  if (
    process.env.FLOW_ENVIRONMENT !== "staging" ||
    !origin ||
    origin !== process.env.NEXT_PUBLIC_APP_URL ||
    new URL(origin).origin !== origin ||
    !origin.startsWith("https://")
  )
    throw new Error();
  if (process.argv[2] === "storage") {
    const configuration = s3ConfigurationFromEnvironment();
    if (
      !configuration ||
      configuration.bucket !== process.env.FLOW_STAGING_BUCKET ||
      !configuration.endpoint.startsWith("https://")
    )
      throw new Error();
    const storageKey = "acceptance/" + randomUUID();
    const bytes = randomBytes(64);
    for (const method of ["PUT", "GET"] as const) {
      const signed = createPresignedS3Request({ configuration, method, storageKey });
      const result = await fetch(signed.url, {
        method,
        headers: signed.headers,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        body: method === "PUT" ? new Uint8Array(bytes) : undefined,
      });
      if (
        !result.ok ||
        (method === "GET" && !bytes.equals(Buffer.from(await result.arrayBuffer())))
      )
        throw new Error();
    }
    console.log("PASS signed staging object upload and exact byte readback");
  } else if (process.argv[2] === "email") {
    const to = process.env.FLOW_STAGING_TEST_EMAIL;
    if (!to || !process.stdin.isTTY) throw new Error();
    const code = randomBytes(8).toString("hex");
    const rendered = emailTemplate("SECURITY_ALERT", {
      organizationName: "FLOW",
      title: "Staging delivery check",
      body: "Receipt reference " + code,
    });
    await sendWithResend({
      ...rendered,
      to,
      from: process.env.RESEND_FROM_EMAIL,
      queueId: randomUUID(),
    });
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const received = Buffer.from(
        (await input.question("Enter the receipt reference from the designated inbox: ")).trim(),
      );
      if (received.length !== code.length || !timingSafeEqual(received, Buffer.from(code)))
        throw new Error();
    } finally {
      input.close();
    }
    console.log("PASS provider acceptance and inbox receipt");
  } else throw new Error();
}
main().catch(() => {
  console.error(
    "Staging provider check failed. Verify the selected mode, private configuration and provider status.",
  );
  process.exitCode = 1;
});
