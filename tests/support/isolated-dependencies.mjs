import { spawn, spawnSync } from "node:child_process";
import { redisLaunch } from "../../scripts/redis-launch.mjs";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { readFile, mkdtemp, realpath, rm, writeFile, unlink } from "node:fs/promises";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { verifyRegistration } from "./registration-workflows.mjs";
import { verifyLocalWorkflows } from "./local-workflows.mjs";

const sandbox = await mkdtemp(join(await realpath(tmpdir()), "flow-dependencies-"));
const cluster = join(sandbox, "cluster");
const random = () => randomBytes(32).toString("base64url");
const localPassword = random();
const pg = (name) =>
  process.env.PG_BIN_DIR
    ? join(process.env.PG_BIN_DIR, process.platform === "win32" ? name + ".exe" : name)
    : name;
const options = { windowsHide: true, stdio: "ignore" };
const children = [];
let running = false;
let db;
let fixtureStorage, httpsFixture;
let stage = "allocating loopback ports";
async function port() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const value = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return value;
}
function checked(command, args, extra = {}) {
  const result = spawnSync(command, args, { ...options, ...extra });
  if (result.status !== 0) throw new Error("Command failed during " + stage);
}
function start(command, args, extra) {
  const child = spawn(command, args, { ...options, ...extra });
  const exited = once(child, "exit").catch(() => {});
  children.push({ child, exited });
  return child;
}
try {
  const pgPort = await port();
  stage = "initializing isolated PostgreSQL";
  const passwordFile = join(sandbox, "init-password");
  await writeFile(passwordFile, localPassword, { mode: 0o600, flag: "wx" });
  checked(pg("initdb"), [
    "-D",
    cluster,
    "-U",
    "flow_test",
    "--pwfile",
    passwordFile,
    "-A",
    "scram-sha-256",
    "--no-locale",
    "--encoding=UTF8",
  ]);
  await unlink(passwordFile);
  stage = "starting isolated PostgreSQL";
  checked(pg("pg_ctl"), [
    "-w",
    "-D",
    cluster,
    "-l",
    join(sandbox, "postgres.log"),
    "-o",
    "-h 127.0.0.1 -p " + pgPort + (process.platform === "win32" ? "" : " -c unix_socket_directories=''"),
    "start",
  ]);
  running = true;
  const databaseUrl =
    "postgresql://flow_test:" + localPassword + "@127.0.0.1:" + pgPort + "/postgres";
  const redisPort = await port();
  stage = "starting isolated Redis";
  const useRedis = process.env.FLOW_CHECK_REDIS === "true";
  if (useRedis) {
    const launch = redisLaunch(redisPort, false);
    const redis = start(launch.executable, launch.args, { cwd: sandbox, env: launch.env });
    await once(redis, "spawn");
    stage = "waiting for isolated Redis PONG";
    const { createClient } = await import("@redis/client");
    for (let attempt = 0; attempt < 60; attempt++) {
      const probe = createClient({socket:{host:"127.0.0.1",port:redisPort,reconnectStrategy:false,connectTimeout:500}});
      probe.on("error", () => {});
      try {
        await probe.connect();
        if (await probe.ping() === "PONG") break;
      } catch {
        if (redis.exitCode !== null || attempt === 59) throw new Error("Redis startup failed");
      } finally {
        if (probe.isOpen) await probe.disconnect();
      }
      await sleep(250);
    }
  }
  const appPort = await port();
  let origin = "http://127.0.0.1:" + appPort;
  if(process.env.FLOW_BROWSER==="webkit" && (process.env.FLOW_NAV_UI==="true" || process.env.FLOW_CLUB_UI==="true" || process.env.FLOW_GAPS==="true")){
    stage="starting disposable HTTPS endpoint";
    const {startTls}=await import("./test-https.mjs");
    httpsFixture=await startTls(sandbox,appPort);
    origin="https://127.0.0.1:"+httpsFixture.address().port;
  }
  const env = {
    ...process.env,
    NODE_ENV: "production",
    HOSTNAME: "127.0.0.1",
    PORT: String(appPort),
    FLOW_REGISTRATION_APPROVAL_EMAIL: "approver@example.invalid",
    FLOW_REGISTRATION_ORG_ID: crypto.randomUUID(),
    FLOW_ENVIRONMENT:"local", FLOW_EMAIL_TRANSPORT:"local-smtp", FLOW_LOCAL_SMTP_PORT:String(await port()),
    DATABASE_URL: databaseUrl,
    DIRECT_URL: databaseUrl,
    NEXT_PUBLIC_APP_URL: origin,
    REDIS_URL: useRedis ? "redis://127.0.0.1:" + redisPort : "",
    FLOW_RATE_LIMIT_BACKEND: useRedis ? "redis" : "memory",
    FLOW_DEV_AUTH: "false",
    FLOW_ALLOW_DEMO_SEED: "false",
  };
  for (const name of [
    "BETTER_AUTH_SECRET",
    "FLOW_WORKER_SECRET",
    "CSRF_SECRET",
    "STORAGE_SIGNING_SECRET",
    "AUDIT_SIGNING_KEY",
    "INTEGRATION_ENCRYPTION_KEY",
  ])
    env[name] = random();
  for (const name of [
    "RESEND_API_KEY",
    "RESEND_FROM_EMAIL",
    "S3_ENDPOINT",
    "S3_REGION",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "CLAMAV_URL",
    "OCR_PROVIDER_URL",
    "OCR_PROVIDER_TOKEN",
  ])
    env[name] = "";
  let probeAvailable=true;
  env.FLOW_MONITOR_SECRET=random();
  const fixtureBackup = Buffer.from("FLOW checksum integration fixture");
  fixtureStorage = createHttpServer((request, response) => {
    const path = new URL(request.url, origin).pathname;
    if(probeAvailable && path==="/fixtures/operations/readiness.txt" && request.url.includes("X-Amz-Signature")) {
      response.setHeader("content-length","13"); response.end("FLOW-ready-v1");return;
    }
    if (request.method === "GET" && path === "/fixtures/checksum") response.end(fixtureBackup);
    else {
      response.writeHead(404);
      response.end();
    }
  });
  fixtureStorage.listen(0, "127.0.0.1");
  await once(fixtureStorage, "listening");
  Object.assign(env, {
    S3_ENDPOINT: "http://127.0.0.1:" + fixtureStorage.address().port,
    S3_BUCKET: "fixtures",
    S3_REGION: "local",
    S3_ACCESS_KEY_ID: random(),
    S3_SECRET_ACCESS_KEY: random(),
  });
  if(process.env.FLOW_CLUB_UI==="true" || process.env.FLOW_CLOSURE==="true"){
    const local=JSON.parse(await readFile(join(process.env.LOCALAPPDATA,"FlowTreasuryLocal","runtime.json"),"utf8"));
    if(!local.S3_SECRET_ACCESS_KEY)throw Error("Missing local storage");
    Object.assign(env,{S3_ENDPOINT:"http://127.0.0.1:9000",S3_BUCKET:"flow-local",S3_REGION:"us-east-1",S3_ACCESS_KEY_ID:"flow-local",S3_SECRET_ACCESS_KEY:local.S3_SECRET_ACCESS_KEY});
  }
  stage = "applying migrations to the new temporary cluster";
  checked(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env });
  db = new PrismaClient({ datasourceUrl: databaseUrl });
  if(process.env.FLOW_ACCOUNTING_ONLY==="true") {
    stage="rollback and unit tests on isolated cluster";
    const suite=spawnSync(process.execPath,["tests/support/run-tests.cjs","--test","tests/**/*.test.ts"],{...options,env:{...process.env,DATABASE_URL:databaseUrl,DIRECT_URL:databaseUrl},stdio:["ignore","pipe","ignore"],encoding:"utf8"});
    console.log(suite.stdout.split("\n").filter(line=>/^(. |# )?(tests|pass|fail|skipped) \d+/.test(line)).join("\n"));
    if(suite.status!==0) throw new Error("Unit or integration tests failed");
    stage="isolated PostgreSQL journals";
    const check=spawnSync(process.execPath,["--conditions=react-server","--import","tsx","tests/support/accounting.cjs"],{
      ...options,env:{...env,NODE_PATH:join(process.cwd(),"node_modules/next/dist/compiled"),FLOW_DISPOSABLE_DB:databaseUrl},stdio:["ignore","pipe","ignore"],encoding:"utf8"});
    console.log(check.stdout);
    if(check.status!==0) throw new Error("Accounting suite failed");
  } else {
  stage = "starting built application";
  const render = process.env.FLOW_RENDER_SMOKE === "true";
  if(render){
    checked(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "status"], { env });
    if(!useRedis || process.env.RENDER==="true") throw Error("Use isolated local Redis");
    Object.assign(env,{FLOW_ENVIRONMENT:"staging",FLOW_RENDER_STAGING:"true",FLOW_EMAIL_TRANSPORT:"",FLOW_WEB_HOST:"localhost",RENDER:"false"});
  }
  const app = start(process.execPath, [render?"scripts/render-web.mjs":"tests/support/serve-built-app.mjs"], { env });
  let healthy = false;
  for (let i = 0; i < 100 && app.exitCode === null; i++) {
    try {
      healthy = (await fetch(origin + (render ? "/api/health/live" : "/api/health"))).ok;
    } catch {}
    if (healthy) break;
    await sleep(250);
  }
  if (!healthy) throw new Error("Application failed to start");
  if(render){
    const {verifyRender} = await import("./render-smoke.mjs");
    await verifyRender({env,origin,start,stage:s=>{stage=s}});
  } else if(process.env.FLOW_OPERATIONS_ONLY==="true"){
    stage="isolated alert integration";
    const { checkMonitor }=await import("./operations-check.mjs");
    await checkMonitor({db,origin,env,stage:s=>{stage=s},disableStorage:()=>{probeAvailable=false},stopDatabase:async()=>{
      await db.$disconnect();
      checked(pg("pg_ctl"),["-D",cluster,"-w","-m","fast","stop"]);
      running=false;
    }});
  } else if (process.env.FLOW_GAPS==="true" || process.env.FLOW_ROUTE_UI==="true" || process.env.FLOW_NAV_UI==="true" || process.env.FLOW_CLUB_UI==="true" || process.env.FLOW_CHECK_DOCUMENTS_ONLY === "true" || process.env.FLOW_BOOKS_UI==="true") {
    stage = "document workflow fixtures";
    const organization = await db.organization.create({ data: {
      name: "Documents", slug: "documents", institution: "Fixture",
      contactEmail: "docs@example.invalid", status: "ACTIVE",
    } });
    const { verifyRoleWorkflows } = await import("./role-workflows.mjs");
    await verifyRoleWorkflows({ db, origin, runWorker:async()=>{const r=await fetch(origin+"/api/jobs/worker",{method:"POST",headers:{"content-type":"application/json","x-flow-worker-secret":env.FLOW_WORKER_SECRET},body:JSON.stringify({limit:1})});if(!r.ok)throw new Error("Worker unavailable");await r.arrayBuffer();}, organizationId: organization.id, stage: value => { stage = value; } });
    if(process.env.FLOW_RESTORE_FIXTURE==="true"){
      stage="recovering populated disposable database";
      const drill=spawnSync(process.execPath,["scripts/backup-drill.mjs"],{
        ...options,env:{...env,NODE_ENV:"test",FLOW_BACKUP_NONPROD:"true",FLOW_BACKUP_TEMP_CLUSTER:"true",
          FLOW_REQUIRE_FINANCIAL_FIXTURE:"true",FLOW_BACKUP_RESTORE_URL:"",FLOW_BACKUP_CREATE_RECOVERY_DB:"false"},
        stdio:["ignore","pipe","pipe"],encoding:"utf8"});
      console.log(drill.stdout);
      if(drill.status!==0) throw new Error("Restore fixture failed");
    }
  } else {
  if (useRedis && !process.env.FLOW_CHECK_REGISTRATION_ONLY) {
    stage = "concurrent Redis request limit and window expiry";
    checked(process.execPath, ["tests/support/redis-rate-limit.cjs"], { env });
    stage = "worker crash, Redis heartbeat expiry and replacement worker recovery";
    const worker = () => start(process.execPath, ["scripts/worker.mjs"], {
      env: { ...env, FLOW_INTERNAL_URL: origin, FLOW_WORKER_POLL_MS: "1000" },
    });
    async function waitForHeartbeat(expected, seconds) {
      for (let attempt = 0; attempt < seconds; attempt++) {
        const response = await fetch(origin + "/api/health/readiness", { signal: AbortSignal.timeout(5000) });
        const { data } = await response.json();
        if (data.checks.rateLimit && data.checks.worker === expected) return;
        await sleep(1000);
      }
      throw new Error("Heartbeat transition timed out");
    }
    stage = "initial worker heartbeat";
    const first = worker();
    await waitForHeartbeat(true, 45);
    const crash = once(first, "exit");
    first.kill("SIGKILL");
    await crash;
    stage = "heartbeat expiry";
    await waitForHeartbeat(false, 45);
    stage = "queue recovery fixtures";
    const tenant = await db.organization.create({ data: {
      name: "Worker recovery fixture", slug: "worker-recovery", institution: "Fixture",
      contactEmail: "worker@example.invalid", status: "REGISTERED",
    } });
    const pending = await db.job.create({ data: {
      organizationId: tenant.id, type: "SCHEDULED_REPORT", payload: {}, maxAttempts: 1,
    } });
    const interrupted = await db.job.create({data:{
      organizationId:tenant.id, type:"SCHEDULED_REPORT", payload:{}, attempts:1,
      status:"PROCESSING", updatedAt:new Date(Date.now()-900_000),
    }});
    stage = "replacement worker heartbeat";
    const replacement = worker();
    await waitForHeartbeat(true, 45);
    stage = "queued job recovery";
    const processed = await db.job.findUniqueOrThrow({ where: { id: pending.id } });
    if (processed.status !== "SUCCEEDED" || processed.attempts !== 1 || processed.result?.scheduledReports !== 0)
      throw new Error("Queued work was not recovered");
    stage = "expired lease recovery";
    const recovered = await db.job.findUniqueOrThrow({where:{id:interrupted.id}});
    if(recovered.status!=="SUCCEEDED" || recovered.attempts!==2) throw new Error("Expired lease not recovered");
    console.log("PASS simulated interrupted scheduled report recovered once");
    const stopped = once(replacement, "exit");
    replacement.kill();
    await stopped;
    console.log("PASS worker crash, heartbeat expiry and queued job processed after restart on real Redis");
  }
  if (!process.env.FLOW_CHECK_REGISTRATION_ONLY) await verifyLocalWorkflows({
    db,
    origin,
    useRedis,
    fixtureBackup,
    workerSecret: env.FLOW_WORKER_SECRET,
    stage: (value) => {
      stage = value;
    },
  });
  if (process.env.FLOW_WORKER_ONLY !== "true") {
  // Browser navigation and OTP tests have independent request budgets in normal use.
  if (!process.env.FLOW_CHECK_REGISTRATION_ONLY) await sleep(61_000);
  await verifyRegistration({db,origin,env,stage:value=>{stage=value}});
  }
  }
  }
} catch (error) {
  // Never serialize raw DB, auth or transport errors, which may contain credentials.
  console.error("FAIL " + stage + (error.safeDetail ? " (" + error.safeDetail + ")" : ""));
  process.exitCode = 1;
} finally {
  for (const { child, exited } of children.reverse()) {
    if (child.exitCode === null) child.kill();
    await exited;
  }
  httpsFixture?.closeAllConnections();
  httpsFixture?.close();
  await db?.$disconnect();
  if (fixtureStorage?.listening) await new Promise((resolve) => fixtureStorage.close(resolve));
  if (running) checked(pg("pg_ctl"), ["-D", cluster, "-w", "-m", "fast", "stop"]);
  const owned = await realpath(sandbox);
  if (
    dirname(owned) === (await realpath(tmpdir())) &&
    basename(owned).startsWith("flow-dependencies-")
  )
    await rm(owned, { recursive: true, force: true, maxRetries: 4 });
}
