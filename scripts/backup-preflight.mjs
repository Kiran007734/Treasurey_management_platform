import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import dotenv from "dotenv";

dotenv.config({ quiet: true });

const requiredUrls = ["DATABASE_URL", "DIRECT_URL"];
const failures = [];

function parseTarget(name) {
  const value = process.env[name];
  if (!value) {
    failures.push(`${name} is missing.`);
    return undefined;
  }

  try {
    const url = new URL(value);
    if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error("unsupported protocol");
    if (!url.hostname || !url.pathname || url.pathname === "/")
      throw new Error("incomplete target");
    const database = decodeURIComponent(url.pathname.slice(1)).split("?")[0];
    if (!database) throw new Error("missing database");
    if (/(^|[-_])(prod|production)([-_]|$)/i.test(database)) {
      failures.push(
        `${name} appears to target a production database; backup drills require an isolated non-production target.`,
      );
    }
    return { host: url.hostname, database };
  } catch {
    failures.push(`${name} is not a valid PostgreSQL connection URL.`);
    return undefined;
  }
}

function commandAvailable(command) {
  const executable = resolveBinary(command);
  const result = spawnSync(executable, ["--version"], { stdio: "ignore", windowsHide: true });
  return !result.error && result.status === 0;
}

function resolveBinary(command) {
  const names = process.platform === "win32" ? [`${command}.exe`, command] : [command];
  if (process.env.PG_BIN_DIR) {
    const explicit = names
      .map((name) => join(process.env.PG_BIN_DIR, name))
      .find((candidate) => existsSync(candidate));
    if (explicit) return explicit;
  }
  if (process.platform === "win32") {
    for (const root of ["C:\\Program Files\\PostgreSQL", "C:\\Program Files (x86)\\PostgreSQL"]) {
      if (!existsSync(root)) continue;
      for (const version of readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)) {
        const candidate = names
          .map((name) => join(root, version, "bin", name))
          .find((entry) => existsSync(entry));
        if (candidate) return candidate;
      }
    }
  }
  return command;
}

const targets = requiredUrls.map(parseTarget);
if (
  targets[0] &&
  targets[1] &&
  (targets[0].host !== targets[1].host || targets[0].database !== targets[1].database)
) {
  failures.push("DATABASE_URL and DIRECT_URL resolve to different host/database targets.");
}

if (process.env.NODE_ENV === "production")
  failures.push("Backup preflight refuses to run with NODE_ENV=production.");
if (process.env.FLOW_BACKUP_NONPROD !== "true")
  failures.push("Set FLOW_BACKUP_NONPROD=true to explicitly approve a non-production drill.");

for (const command of ["pg_dump", "pg_restore", "psql"]) {
  if (!commandAvailable(command)) failures.push(`${command} is not available on PATH.`);
}

console.log("FLOW backup preflight (read-only)");
for (const [name, target] of requiredUrls.map((name, index) => [name, targets[index]])) {
  if (target) console.log(`${name}: host=${target.host}, database=${target.database}`);
}

if (failures.length > 0) {
  console.error("Backup drill is not ready:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(
    "Backup drill prerequisites are ready. Use an isolated restore database and follow docs/disaster-recovery.md.",
  );
}
