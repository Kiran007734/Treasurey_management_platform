import dotenv from "dotenv";
import { redisLaunch } from "./redis-launch.mjs";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createClient } from "@redis/client";
import { S3Client, HeadBucketCommand, CreateBucketCommand } from "@aws-sdk/client-s3";
import { tsImport } from "tsx/esm/api";

const directory = join(process.env.LOCALAPPDATA, "FlowTreasuryLocal");
mkdirSync(directory, { recursive: true });
const settings = join(directory, "runtime.json");
const names = ["BETTER_AUTH_SECRET", "CSRF_SECRET", "STORAGE_SIGNING_SECRET", "AUDIT_SIGNING_KEY",
  "INTEGRATION_ENCRYPTION_KEY", "FLOW_WORKER_SECRET", "S3_SECRET_ACCESS_KEY"];
const random = () => randomBytes(32).toString("base64url");
async function main() {
  dotenv.config({ quiet: true });
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const db = new URL(process.env[key]);
    if (!["127.0.0.1", "localhost", "[::1]"].includes(db.hostname)) throw new Error("Local database required");
  }
  try {
    writeFileSync(settings, JSON.stringify(Object.fromEntries(names.map(k => [k, random()]))), { flag: "wx", mode: 0o600 });
  } catch (error) { if (error.code !== "EEXIST") throw error; }
  const saved = JSON.parse(readFileSync(settings, "utf8"));
  for (const name of names) {
    const value = process.env[name] || "";
    if (name === "S3_SECRET_ACCESS_KEY" || !value || /replace|generate-a-unique|placeholder/i.test(value)) process.env[name] = saved[name];
  }
  Object.assign(process.env, { NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    HOSTNAME: "127.0.0.1", PORT: "3000", FLOW_ENVIRONMENT: "local", FLOW_EMAIL_TRANSPORT: "local-smtp",
    FLOW_DEV_AUTH: "false", FLOW_ALLOW_DEMO_SEED: "false", FLOW_RATE_LIMIT_BACKEND: "redis",
    FLOW_INTERNAL_URL: "http://127.0.0.1:3000", REDIS_URL: "redis://127.0.0.1:6379",
    S3_ENDPOINT: "http://127.0.0.1:9000", S3_REGION: "us-east-1", S3_BUCKET: "flow-local",
    S3_ACCESS_KEY_ID: "flow-local", RESEND_API_KEY: "", RESEND_FROM_EMAIL: "" });
  const action = process.argv[2];
  if (action === "web") {
    const file = join(directory, "test-logins.clixml");
    const xml = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
    const contents = xml.toString(xml[0] === 0xff && xml[1] === 0xfe ? "utf16le" : "utf8");
    const names = [...contents.matchAll(/<S N="UserName">([a-z-]+\.[0-9a-f]{32}@flow\.localhost\.invalid)<\/S>/g)].map(match=>match[1]);
    process.env.FLOW_MAILBOX_FIXTURES = names.join(",");
    return import("../tests/support/serve-built-app.mjs");
  }
  if (action === "mail") return import("./local-mailbox.mjs");
  if (action === "redis-server") {
    const data = join(directory, "redis");
    mkdirSync(data, {recursive:true});
    const launch = redisLaunch(6379, true);
    const result = spawnSync(launch.executable, launch.args, {env:launch.env,cwd:data,stdio:"inherit",windowsHide:true});
    if (result.status !== 0) throw new Error("Local Redis exited");
    return;
  }
  if (action === "s3proxy") {
    const objects = join(directory, "objects");
    mkdirSync(objects, { recursive: true });
    const config = join(directory, "s3proxy.properties");
    writeFileSync(config, [
      "s3proxy.authorization=aws-v4", "s3proxy.endpoint=" + process.env.S3_ENDPOINT,
      "s3proxy.identity=" + process.env.S3_ACCESS_KEY_ID, "s3proxy.credential=" + process.env.S3_SECRET_ACCESS_KEY,
      "s3proxy.cors-allow-origins=http://localhost:3000", "s3proxy.cors-allow-methods=GET PUT HEAD",
      "s3proxy.cors-allow-headers=*", "jclouds.provider=filesystem",
      "jclouds.filesystem.basedir=" + objects.replaceAll("\\", "/"),
    ].join("\n"), { mode: 0o600 });
    const jre = join(directory, "bin", "jre");
    const distribution = readdirSync(jre, { withFileTypes: true }).find(f => f.isDirectory());
    const java = join(jre, distribution.name, "bin", "java.exe");
    const result = spawnSync(java, ["-jar", join(directory, "bin", "s3proxy.jar"), "--properties", config], { windowsHide:true, stdio:"inherit" });
    if (result.status !== 0) throw new Error("Local object store exited");
    return;
  }
  if (action === "compose") {
    const docker = process.env.FLOW_DOCKER_EXE || "docker";
    const endpoint = spawnSync(docker, ["context","inspect","desktop-linux","--format","{{.Endpoints.docker.Host}}"], {encoding:"utf8",windowsHide:true});
    if (endpoint.status !== 0 || !endpoint.stdout.trim().startsWith("npipe:////./pipe/")) throw new Error("Local Docker engine required");
    const services = (process.env.FLOW_COMPOSE_SERVICES || "redis storage").split(" ");
    if (!services.every(name => ["redis","storage"].includes(name))) throw new Error("Invalid local services");
    const result = spawnSync(docker, ["--context", "desktop-linux", "compose", "--env-file", "NUL", "-p", "flow-treasury-local", "-f", "compose.local.yml", "up", "-d", ...services], {stdio:"inherit", windowsHide:true});
    if (result.status !== 0) throw new Error("Local Compose failed");
    return;
  }
  if (action === "storage") {
    const client = new S3Client({endpoint:process.env.S3_ENDPOINT, region:process.env.S3_REGION, forcePathStyle:true,
      credentials:{accessKeyId:process.env.S3_ACCESS_KEY_ID,secretAccessKey:process.env.S3_SECRET_ACCESS_KEY}});
    const Bucket = process.env.S3_BUCKET;
    try { await client.send(new HeadBucketCommand({Bucket})); }
    catch (error) { if (error.$metadata?.httpStatusCode !== 404) throw error; await client.send(new CreateBucketCommand({Bucket})); }
    const { createPresignedS3Request, s3ConfigurationFromEnvironment } = await tsImport("../src/server/storage/s3.service.ts", import.meta.url);
    const configuration = s3ConfigurationFromEnvironment();
    const marker = join(directory, "storage-check.json");
    const existing = existsSync(marker);
    const {key, body} = existing ? JSON.parse(readFileSync(marker, "utf8")) : {key:"acceptance/" + random(),body:random()};
    async function readback() {
      const signed = createPresignedS3Request({configuration, method:"GET",storageKey:key});
      const response = await fetch(signed.url, {redirect:"error"});
      if (!response.ok || await response.text() !== body) throw new Error("Local signed read failed");
    }
    if (existing) await readback();
    const put = createPresignedS3Request({configuration, method:"PUT",storageKey:key,contentType:"text/plain"});
    if (!(await fetch(put.url, {method:"PUT",headers:put.headers,body,redirect:"error"})).ok) throw new Error("Local signed write failed");
    await readback();
    if (!existing) writeFileSync(marker,JSON.stringify({key,body}),{flag:"wx",mode:0o600});
    const unsigned = await fetch(process.env.S3_ENDPOINT + "/" + Bucket + "/" + key);
    if (unsigned.status !== 403) throw new Error("Unexpected public object access");
    console.log("PASS local S3 write, read and anonymous denial");
    return;
  }
  if (action !== "redis" && action !== "worker") throw new Error("Unknown action");
  const client = createClient({url:process.env.REDIS_URL,socket:{reconnectStrategy:false,connectTimeout:1500}});
  client.on("error", () => {});
  await client.connect();
  let server;
  try {
    const info = await client.info("server");
    const redisVersion = /^redis_version:([\d.]+)/m.exec(info)?.[1];
    const garnetVersion = /^garnet_version:([\d.]+)/m.exec(info)?.[1];
    if (await client.ping() !== "PONG" || !redisVersion?.startsWith("7.")) throw new Error("Redis 7 required");
    server = garnetVersion ? "Garnet " + garnetVersion + " (Redis interface " + redisVersion + ")" : "Redis " + redisVersion;
  } finally { await client.quit(); }
  if (action === "worker") return import("./worker.mjs");
  console.log("PASS loopback connectivity to " + server);
}
main().catch(() => { console.error("Local " + process.argv[2] + " failed. Check the loopback service and private local settings."); process.exitCode = 1; });
