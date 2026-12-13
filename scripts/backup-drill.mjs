import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import {
  writeFileSync,
  unlinkSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import dotenv from "dotenv";

dotenv.config({ quiet: true });

const sourceUrl = process.env.DIRECT_URL;
const restoreUrl = process.env.FLOW_BACKUP_RESTORE_URL;
const createRecoveryDatabase = process.env.FLOW_BACKUP_CREATE_RECOVERY_DB === "true";
const useTemporaryCluster = process.env.FLOW_BACKUP_TEMP_CLUSTER === "true";
const temporaryDirectory = mkdtempSync(join(tmpdir(), "flow-backup-drill-"));
let temporaryClusterData;
let temporaryClusterStarted = false;

function fail(message) {
  throw new Error(message);
}

function parseDatabaseUrl(value, name) {
  if (!value) fail(`${name} is missing.`);
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${name} is not a valid PostgreSQL URL.`);
  }
  if (
    !/^postgres(ql)?:$/.test(url.protocol) ||
    !url.hostname ||
    !url.pathname ||
    url.pathname === "/"
  ) {
    fail(`${name} is not a valid PostgreSQL URL.`);
  }
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!database || /(^|[-_])(prod|production)([-_]|$)/i.test(database)) {
    fail(`${name} must target a non-production database.`);
  }
  return {
    host: url.hostname,
    port: url.port || "5432",
    username: decodeURIComponent(url.username),
    password: url.password ? decodeURIComponent(url.password) : undefined,
    database,
    sslmode: url.searchParams.get("sslmode") || undefined,
  };
}

function findWindowsPostgresBinary(command) {
  const names = [`${command}.exe`, command];
  if (process.env.PG_BIN_DIR) {
    const explicit = names
      .map((name) => join(process.env.PG_BIN_DIR, name))
      .find((candidate) => existsSync(candidate));
    if (explicit) return explicit;
  }
  if (process.platform !== "win32") return command;
  for (const root of ["C:\\Program Files\\PostgreSQL", "C:\\Program Files (x86)\\PostgreSQL"]) {
    if (!existsSync(root)) continue;
    const versions = readDirectoryNames(root);
    for (const version of versions) {
      const candidate = names
        .map((name) => join(root, version, "bin", name))
        .find((entry) => existsSync(entry));
      if (candidate) return candidate;
    }
  }
  return command;
}

function readDirectoryNames(directory) {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

function run(command, args, environment) {
  const result = spawnSync(command, args, { env: environment, stdio: "ignore", windowsHide: true });
  if (result.error || result.status !== 0)
    fail(`${command.split(/[\\/]/).pop()} failed with exit code ${result.status ?? "unknown"}.`);
}

function capture(command, args, environment) {
  const result = spawnSync(command, args, {
    env: environment,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  });
  if (result.error || result.status !== 0)
    fail(`${command.split(/[\\/]/).pop()} failed with exit code ${result.status ?? "unknown"}.`);
  return result.stdout.trim();
}

function connectionArgs(target, includeDatabase = true) {
  const args = ["-h", target.host, "-p", target.port, "-U", target.username];
  if (includeDatabase) args.push("-d", target.database);
  return args;
}

function childEnvironment(target) {
  const environment = { ...process.env };
  delete environment.PGPASSWORD;
  if (target.password) environment.PGPASSWORD = target.password;
  if (target.sslmode) environment.PGSSLMODE = target.sslmode;
  return environment;
}

function connectionString(target) {
  const credentials = target.username
    ? `${encodeURIComponent(target.username)}${target.password ? `:${encodeURIComponent(target.password)}` : ""}@`
    : "";
  return `postgresql://${credentials}${target.host}:${target.port}/${encodeURIComponent(target.database)}?schema=public`;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : undefined;
      server.close((error) =>
        error
          ? reject(error)
          : port
            ? resolve(port)
            : reject(new Error("Could not allocate a temporary port.")),
      );
    });
  });
}

try {
  if (process.env.NODE_ENV === "production")
    fail("Backup drill refuses to run with NODE_ENV=production.");
  if (process.env.FLOW_BACKUP_NONPROD !== "true")
    fail("Set FLOW_BACKUP_NONPROD=true to explicitly approve a non-production drill.");

  const source = parseDatabaseUrl(sourceUrl, "DIRECT_URL");
  let restore = restoreUrl ? parseDatabaseUrl(restoreUrl, "FLOW_BACKUP_RESTORE_URL") : undefined;
  let createdRecoveryDatabase;
  if (useTemporaryCluster && (restore || createRecoveryDatabase))
    fail("Choose only one isolated recovery mode.");
  if (useTemporaryCluster && !["localhost", "127.0.0.1", "::1"].includes(source.host))
    fail("Temporary-cluster restore mode only accepts a local source database.");
  if (
    restore &&
    restore.host === source.host &&
    restore.port === source.port &&
    restore.database === source.database
  ) {
    fail("FLOW_BACKUP_RESTORE_URL must target a separate recovery database.");
  }

  const pgDump = findWindowsPostgresBinary("pg_dump");
  const pgRestore = findWindowsPostgresBinary("pg_restore");
  if (!pgDump || !pgRestore) fail("pg_dump and pg_restore are required on PATH or in PG_BIN_DIR.");

  const archivePath = join(temporaryDirectory, "flow-treasury.backup");

  const tablesToCheck = [
    "organizations",
    "users",
    "memberships",
    "platform_admin_grants",
    "transactions",
    "ledger_entries",
    "journals",
    "journal_lines",
    "reimbursements",
    "audit_logs",
    "documents",
  ];
  // Compare canonical row contents without exporting any record values to the console.
  function manifest(target, snapshot) {
    const select = tablesToCheck
      .map(
        (name) =>
          "SELECT '" +
          name +
          "', count(*), sum(('x'||left(md5(to_jsonb(t)::text),16))::bit(64)::bigint) FROM public." +
          name +
          " t",
      )
      .join(" UNION ALL ");
    const query =
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; " +
      (snapshot ? "SET TRANSACTION SNAPSHOT '" + snapshot + "'; " : "") +
      "SET LOCAL TIME ZONE 'UTC'; " +
      select +
      " ORDER BY 1; COMMIT;";
    return capture(
      findWindowsPostgresBinary("psql"),
      [...connectionArgs(target), "-XqAt", "-v", "ON_ERROR_STOP=1", "-c", query],
      childEnvironment(target),
    );
  }
  let expected;
  const dump = (extra) =>
    run(
      pgDump,
      [
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        "--file",
        archivePath,
        ...extra,
        ...connectionArgs(source),
      ],
      childEnvironment(source),
    );
  if (useTemporaryCluster) {
    const db = new PrismaClient({ datasourceUrl: sourceUrl });
    try {
      await db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET TRANSACTION READ ONLY`;
          const [{ id }] = await tx.$queryRaw`SELECT pg_export_snapshot() AS id`;
          if (!/^[0-9A-F-]+$/i.test(id)) fail("Invalid PostgreSQL snapshot identifier.");
          expected = manifest(source, id);
          dump(["--snapshot", id]);
        },
        { isolationLevel: "RepeatableRead", timeout: 300000 },
      );
    } catch {
      fail("Snapshot comparison or source dump failed.");
    } finally {
      await db.$disconnect();
    }
  } else dump([]);
  if (!existsSync(archivePath) || statSync(archivePath).size === 0)
    fail("pg_dump did not create a non-empty archive.");
  run(pgRestore, ["--list", archivePath], process.env);

  const checksum = createHash("sha256").update(readFileSync(archivePath)).digest("hex");
  console.log(
    `Backup archive/list verification passed (bytes=${statSync(archivePath).size}, sha256=${checksum}).`,
  );

  if (!restore && useTemporaryCluster) {
    const initdb = findWindowsPostgresBinary("initdb");
    const pgCtl = findWindowsPostgresBinary("pg_ctl");
    const createdb = findWindowsPostgresBinary("createdb");
    if (!initdb || !pgCtl || !createdb)
      fail("initdb, pg_ctl, and createdb are required for the temporary recovery cluster.");
    temporaryClusterData = join(temporaryDirectory, "cluster");
    const temporaryPort = await findFreePort();
    const recoveryUser = "flow_recovery_check";
    const recoveryDatabase = "flow_treasury_recovery_check";
    const password = randomBytes(32).toString("hex");
    const pwfile = join(temporaryDirectory, "init-password");
    writeFileSync(pwfile, password, { mode: 0o600, flag: "wx" });
    run(
      initdb,
      [
        "--pgdata",
        temporaryClusterData,
        "--username",
        recoveryUser,
        "--auth=scram-sha-256",
        "--pwfile",
        pwfile,
        "--encoding=UTF8",
        "--no-locale",
      ],
      process.env,
    );
    unlinkSync(pwfile);
    run(
      pgCtl,
      [
        "--pgdata",
        temporaryClusterData,
        "--options",
        `-h 127.0.0.1 -p ${temporaryPort}`,
        "--wait",
        "start",
      ],
      process.env,
    );
    temporaryClusterStarted = true;
    restore = {
      host: "127.0.0.1",
      port: String(temporaryPort),
      username: recoveryUser,
      password,
      database: recoveryDatabase,
    };
    run(
      createdb,
      ["-h", restore.host, "-p", restore.port, "-U", restore.username, restore.database],
      childEnvironment(restore),
    );
  } else if (!restore && createRecoveryDatabase) {
    const createdName = `flow_treasury_recovery_check_${new Date()
      .toISOString()
      .replace(/[^0-9]/g, "")
      .slice(0, 14)}`;
    const createdb = findWindowsPostgresBinary("createdb");
    if (!createdb) fail("createdb is required when FLOW_BACKUP_CREATE_RECOVERY_DB=true.");
    run(
      createdb,
      [
        "-h",
        source.host,
        "-p",
        source.port,
        "-U",
        source.username,
        "-d",
        source.database,
        createdName,
      ],
      childEnvironment(source),
    );
    createdRecoveryDatabase = createdName;
    restore = { ...source, database: createdName };
  }

  if (restore) {
    const sql = findWindowsPostgresBinary("psql");
    const query = (stmt) =>
      capture(
        sql,
        [...connectionArgs(restore), "-XqAt", "-v", "ON_ERROR_STOP=1", "-c", stmt],
        childEnvironment(restore),
      );
    if (
      query(
        "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'",
      ) !== "0"
    )
      fail("Restore requires a new empty target.");
    run(
      pgRestore,
      [
        "--single-transaction",
        "--no-owner",
        "--no-privileges",
        "--exit-on-error",
        ...connectionArgs(restore),
        archivePath,
      ],
      childEnvironment(restore),
    );
    const psql = findWindowsPostgresBinary("psql");
    if (!psql) fail("psql is required to verify the isolated recovery target.");
    if (expected) {
      if (expected.split("\n").length !== tablesToCheck.length || manifest(restore) !== expected)
        fail("Critical record counts or row checksums differ.");
      console.log(
        "Matched snapshot counts and aggregate row checksums for " +
          tablesToCheck.length +
          " critical tables.",
      );
    }
    if (useTemporaryCluster) {
      const summary = query(`
        WITH posted AS (
          SELECT j.id, count(l.id) AS n, sum(l.debit-l.credit) AS delta
          FROM journals j LEFT JOIN journal_lines l ON j.id=l."journalId" AND j."organizationId"=l."organizationId"
          WHERE j.status='POSTED' GROUP BY j.id
        ), history AS (
          SELECT *, row_number() OVER w AS pos, lag("integrityHash") OVER w AS prior FROM audit_logs
          WINDOW w AS (PARTITION BY "organizationId" ORDER BY "integritySequence")
        )
        SELECT count(*), count(*) FILTER (WHERE n<2 OR delta<>0),
          (SELECT count(*) FROM history),
          (SELECT count(*) FROM history WHERE pos<>"integritySequence" OR coalesce("integrityHash",'')=''
            OR coalesce("previousHash",'')<>coalesce(prior,'')) FROM posted
      `);
      if (!/^\d+\|0\|\d+\|0$/.test(summary))
        fail("Restored journal or audit continuity check failed.");
      const [journals, , audit] = summary.split("|").map(Number);
      if (process.env.FLOW_REQUIRE_FINANCIAL_FIXTURE === "true" && (!journals || !audit))
        fail("Missing financial restore fixtures.");
      console.log(
        "Restored posted journals=" +
          journals +
          ", audit links=" +
          audit +
          ", imbalances=0, broken links=0",
      );
    }
    const migrations = capture(
      psql,
      [
        ...connectionArgs(restore),
        "-Atc",
        'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;',
      ],
      childEnvironment(restore),
    );
    const tables = capture(
      psql,
      [
        ...connectionArgs(restore),
        "-Atc",
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';",
      ],
      childEnvironment(restore),
    );
    if (
      !/^\d+$/.test(migrations) ||
      Number(migrations) < 1 ||
      !/^\d+$/.test(tables) ||
      Number(tables) < 1
    )
      fail(
        "Recovery integrity queries did not find the restored migration history and public schema.",
      );
    const prismaCli = join(process.cwd(), "node_modules", "prisma", "build", "index.js");
    if (existsSync(prismaCli)) {
      const prismaEnvironment = {
        ...process.env,
        DATABASE_URL: connectionString(restore),
        DIRECT_URL: connectionString(restore),
      };
      run(process.execPath, [prismaCli, "migrate", "status"], prismaEnvironment);
    }
    console.log(
      `Isolated recovery restore and read-only checks passed (migrations=${migrations}, publicTables=${tables}).`,
    );
    if (createdRecoveryDatabase)
      console.log(
        `Recovery database retained for review: ${createdRecoveryDatabase}. Do not remove it without explicit approval.`,
      );
  } else {
    console.log(
      "No restore target supplied; no database was modified. Set FLOW_BACKUP_RESTORE_URL privately to run an isolated restore.",
    );
  }
} catch (error) {
  console.error(`Backup drill failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  if (temporaryClusterStarted && temporaryClusterData) {
    const pgCtl = findWindowsPostgresBinary("pg_ctl");
    if (pgCtl)
      spawnSync(pgCtl, ["--pgdata", temporaryClusterData, "--mode", "fast", "--wait", "stop"], {
        stdio: "ignore",
        windowsHide: true,
      });
  }
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
