import { existsSync, readFileSync } from "node:fs";
import dotenv from "dotenv";
import { z } from "zod";

if (process.env.FLOW_ENVIRONMENT !== "staging") dotenv.config({ quiet: true });

const failures = [];
const required = [
  "NEXT_PUBLIC_APP_URL",
  "DATABASE_URL",
  "DIRECT_URL",
  "FLOW_REGISTRATION_APPROVAL_EMAIL",
  "FLOW_REGISTRATION_ORG_ID",
  "BETTER_AUTH_SECRET",
  "CSRF_SECRET",
  "STORAGE_SIGNING_SECRET",
  "AUDIT_SIGNING_KEY",
  "INTEGRATION_ENCRYPTION_KEY",
  "FLOW_WORKER_SECRET",
  "FLOW_RATE_LIMIT_BACKEND",
  "REDIS_URL",
  "S3_ENDPOINT",
  "S3_REGION",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "RESEND_API_KEY",
  "RESEND_FROM_EMAIL",
];

function value(name) {
  return process.env[name]?.trim() || "";
}

function requireValue(name) {
  const current = value(name);
  if (!current) failures.push(`${name} is missing.`);
  if (/replace-with|generate-a-unique|REPLACE_WITH|your[-_ ]/i.test(current))
    failures.push(`${name} still contains a placeholder.`);
  return current;
}

function parseUrl(name, protocols) {
  const current = requireValue(name);
  if (!current) return undefined;
  try {
    const parsed = new URL(current);
    if (!protocols.includes(parsed.protocol)) throw new Error("protocol");
    return parsed;
  } catch {
    failures.push(`${name} is not a valid configured URL.`);
    return undefined;
  }
}

if (process.env.FLOW_DEPLOYMENT_PREFLIGHT !== "true") {
  console.log(
    "Deployment preflight is opt-in. Set FLOW_DEPLOYMENT_PREFLIGHT=true to validate a production environment.",
  );
  process.exitCode = 2;
} else {
  for (const name of required) requireValue(name);

  if (!z.email().safeParse(value("FLOW_REGISTRATION_APPROVAL_EMAIL")).success)
    failures.push("FLOW_REGISTRATION_APPROVAL_EMAIL must be an email address.");
  if (!z.uuid().safeParse(value("FLOW_REGISTRATION_ORG_ID")).success)
    failures.push("FLOW_REGISTRATION_ORG_ID must identify a dedicated registration workspace.");

  if (value("NODE_ENV") !== "production") failures.push("NODE_ENV must be production.");
  if (value("FLOW_RATE_LIMIT_BACKEND") !== "redis")
    failures.push("FLOW_RATE_LIMIT_BACKEND must be redis.");
  if (value("FLOW_DEV_AUTH") !== "false") failures.push("FLOW_DEV_AUTH must be false.");
  if (value("FLOW_ALLOW_DEMO_SEED") !== "false")
    failures.push("FLOW_ALLOW_DEMO_SEED must be false.");

  const appUrl = parseUrl("NEXT_PUBLIC_APP_URL", ["https:"]);
  if (appUrl && ["localhost", "127.0.0.1", "::1"].includes(appUrl.hostname))
    failures.push("NEXT_PUBLIC_APP_URL must not target localhost.");

  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    const databaseUrl = parseUrl(name, ["postgres:", "postgresql:"]);
    if (process.env.FLOW_ENVIRONMENT === "staging" && databaseUrl) {
      const hostKey = name === "DATABASE_URL" ? "FLOW_STAGING_DB_HOST" : "FLOW_STAGING_DIRECT_DB_HOST";
      if (databaseUrl.host !== requireValue(hostKey) ||
          databaseUrl.pathname.slice(1) !== requireValue("FLOW_STAGING_DB_NAME"))
        failures.push(`${name} does not identify the designated staging database.`);
    }
    if (databaseUrl && ["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname))
      failures.push(`${name} must not target localhost in production.`);
  }

  const redisUrl = parseUrl("REDIS_URL", ["redis:", "rediss:"]);
  if (process.env.FLOW_ENVIRONMENT === "staging") {
    if (value("FLOW_STAGING_DB_NAME") !== requireValue("POSTGRES_DB"))
      failures.push("Compose database name differs from the approved staging database.");
    if (!value("FLOW_STAGING_DB_NAME") || /(^|[-_])(prod|production|dev|development)([-_]|$)/i.test(value("FLOW_STAGING_DB_NAME")))
      failures.push("Use a separate staging database.");
    const monitor = requireValue("FLOW_MONITOR_SECRET");
    if (monitor.length < 32 || required.some(name=>value(name)===monitor))
      failures.push("Monitor requires a distinct secret of at least 32 characters.");
    const sink = parseUrl("FLOW_ALERT_WEBHOOK_URL",["https:"]);
    if (sink && (sink.username || sink.password || sink.hash || ["localhost","127.0.0.1","[::1]"].includes(sink.hostname)))
      failures.push("Use an approved HTTPS alert receiver without userinfo or fragments.");
    if (appUrl?.origin !== requireValue("FLOW_STAGING_ORIGIN") || appUrl?.href !== appUrl?.origin+"/")
      failures.push("Invalid staging public origin.");
    if (value("COMPOSE_PROJECT_NAME") !== requireValue("FLOW_STAGING_PROJECT") || !/^[a-z0-9][a-z0-9_-]+$/.test(value("COMPOSE_PROJECT_NAME")))
      failures.push("Use the isolated staging Compose project.");
    if (redisUrl?.host !== requireValue("FLOW_STAGING_REDIS_HOST"))
      failures.push("REDIS_URL does not identify the designated staging instance.");
    if (value("S3_BUCKET") !== requireValue("FLOW_STAGING_BUCKET"))
      failures.push("S3_BUCKET does not match the designated staging bucket.");
  }
  if (redisUrl && ["localhost", "127.0.0.1", "::1"].includes(redisUrl.hostname))
    failures.push("REDIS_URL must not target localhost in production.");
  parseUrl("S3_ENDPOINT", ["https:"]);
  for (const name of ["CLAMAV_URL", "OCR_PROVIDER_URL"]) {
    if (value(name)) parseUrl(name, ["https:"]);
  }
  if (value("FLOW_EMAIL_TRANSPORT") === "local-smtp")
    failures.push("Local SMTP capture is prohibited outside development.");

  for (const name of [
    "CSRF_SECRET",
    "STORAGE_SIGNING_SECRET",
    "AUDIT_SIGNING_KEY",
    "INTEGRATION_ENCRYPTION_KEY",
    "FLOW_WORKER_SECRET",
    "BETTER_AUTH_SECRET",
  ]) {
    if (value(name).length < 32) failures.push(`${name} must be at least 32 characters.`);
  }
  if (!value("RESEND_FROM_EMAIL").includes("@"))
    failures.push("RESEND_FROM_EMAIL must be an email address.");

  const composePath = new URL("../docker-compose.yml", import.meta.url);
  const compose = existsSync(composePath) ? readFileSync(composePath, "utf8").replaceAll("\r\n", "\n") : "";
  if (!compose) failures.push("docker-compose.yml is missing.");
  if (/5432:5432|6379:6379/.test(compose))
    failures.push("PostgreSQL and Redis must not expose host ports in Compose.");
  if (!compose.includes("$${POSTGRES_USER}") || !compose.includes("$${POSTGRES_DB}"))
    failures.push("Compose PostgreSQL healthcheck must use its configured credentials.");
  const webSection = compose.split("\n  web:\n")[1]?.split("\n  worker:")[0] || "";
  if (!webSection.includes("\n    healthcheck:"))
    failures.push("Compose web service must define a healthcheck for worker/nginx dependencies.");
  for (const name of [
    "BETTER_AUTH_SECRET",
    "FLOW_REGISTRATION_APPROVAL_EMAIL",
    "FLOW_REGISTRATION_ORG_ID",
    "RESEND_API_KEY",
    "RESEND_FROM_EMAIL",
    "S3_ENDPOINT",
    "S3_REGION",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "FLOW_DEV_AUTH",
    "FLOW_ALLOW_DEMO_SEED",
    "FLOW_RATE_LIMIT_BACKEND",
  ]) {
    if (!webSection.includes(`${name}:`)) failures.push(`Compose web service must pass ${name}.`);
  }

  console.log("FLOW deployment preflight (secret values omitted)");
  if (failures.length > 0) {
    console.error("Production deployment is not ready:");
    for (const failure of failures) console.error(`- ${failure}`);
    process.exitCode = 1;
  } else {
    console.log(
      `Production configuration preflight passed for ${required.length} required variables and hardened Compose checks.`,
    );
  }
}
