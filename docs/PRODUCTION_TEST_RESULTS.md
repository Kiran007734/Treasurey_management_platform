# Production engineering test evidence

## Staging operations follow-up | 13 December 2026

**Local GO. Staging and production NO-GO.** This section supersedes earlier monitoring gaps for local implementation only. The original audit remains a point-in-time record. See [staging instructions](STAGING_DEPLOYMENT_GUIDE.md) and [operational targets](OPERATIONS_AND_ALERTING.md).

| Check | Observed result |
|---|---|
| Monitor policy | 4 passed, 0 failed. Simulated application failures, database threshold, missing telemetry, deduplication, reminders, receiver failure with retry and resolution, privacy and invalid configuration. |
| Application errors | 1 passed, 0 failed. A handled 400 left the indicator clear. A handled 503 triggered the indicator. The Next exception handler and structured logger omitted synthetic sensitive context. |
| Isolated operational integration | 6 PASS groups. Built Next server, disposable PostgreSQL, Garnet and a local signed-request storage fixture. Anonymous and worker credentials denied. Verified a missing heartbeat and recovery, local failed email and DEAD job, unavailable object, database outage by stopping the disposable server, and absence of fixture secrets and identifiers from the snapshot and monitor messages. |
| Quality and runtime | TypeScript and ESLint passed. Next production build generated 69 pages. Local startup confirmed Garnet and private S3-compatible write, read and anonymous denial. Local HTTP live, health and readiness returned 200. Unauthenticated operations returned 401. |
| Release preparation | Staging script passed Bash syntax check. Parsed both Compose YAML files and the manual GitHub workflow with js-yaml. Blank staging template rejected with exit 1 including missing monitor, receiver, project and bucket settings. |
| External | BLOCKED. No Docker CLI on PATH. No Compose runtime validation, hosted workflow, DNS, TLS, staging databases, private bucket, real sender delivery or live alert receiver tested. No deployment or provider notification sent. |

The 11 passing tests and groups above are focused results. No previous engineering or frontend test counts are added. The receiver was simulated. The storage fixture checked for a signed request and returned controlled bytes. It did not authenticate signatures against a real external service. The isolated database stop affected only the newly allocated temporary process. No production or development records were edited. No migration was added.

```powershell
node --test tests/support/operations.test.mjs
node tests/support/run-tests.cjs --test tests/unit/operations.test.ts
npm.cmd run build
.\scripts\start-local.ps1
$env:PG_BIN_DIR=(Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS="true"
$env:FLOW_OPERATIONS_ONLY="true"
npm.cmd run test:isolated
npm.cmd run typecheck
npm.cmd run lint
& 'C:\Program Files\Git\bin\bash.exe' -n scripts/staging.sh
node -e "for(const file of ['compose.staging.yml','.github/workflows/staging.yml','docker-compose.yml'])console.log(file,Object.keys(require('js-yaml').load(require('fs').readFileSync(file,'utf8'))))"
```

Negative test from a clean shell without deployment secrets

```powershell
$env:FLOW_ENVIRONMENT="staging"
$env:FLOW_DEPLOYMENT_PREFLIGHT="true"
node --env-file=.env.staging.example scripts/deployment-preflight.mjs
```

Changed areas include the shared response and logging helpers, Next instrumentation and proxy, mail and storage paths, the private jobs/operations endpoint, monitor and acceptance scripts, staging checks and workflow, nginx, environment template, route inventory, tests and operating documents. Authentication and accounting rules remain unchanged.

## Earlier engineering run

13 December 2026 | Windows local execution | **Production NO-GO**

These are focused checks of changed areas. Earlier browser, role, accounting and document evidence is referenced in [the audit](PRODUCTION_ENGINEERING_AUDIT.md). The previous 108 checks and groups are excluded. The work did not invoke hosted deployments, change the schema, issue destructive SQL, rotate user credentials or mutate existing financial records.

## Results

| Check | Result | Evidence |
|---|---|---|
| Engineering and infrastructure unit files | 16 passed, 0 failed, 0 skipped | Two new tests for destination policy and bounded retry spread plus 14 existing infrastructure cases including signing, encryption, storage and scheduler rules. |
| Worker mode | 10 printed PASS groups, exit 0 | Isolated PostgreSQL and Redis-compatible Garnet. Child Redis concurrent window check also exited successfully. Interrupted scheduled report recovered once, worker exit and stale heartbeat detected, replacement processed pending work, heartbeat and limiter ready. Existing identity verification, reset and revocation, MFA, Member workspace and privileged denial passed. Overlapping scheduler calls and replay, concurrent claims, persisted task effects, email retry with matching job due date and terminal DEAD, and backup retry with fixture checksum passed. No actual provider delivery inferred. |
| Files mode | 6 passed, 0 failed | Background CSV, XLSX, PDF, committed-artifact replay, missing object, terminal failure. Matched the 3,000-row date fixture, scoped retrieval and expiry in the existing harness. Actual local private object storage. |
| Risks mode | 6 passed, 0 failed | Concurrent profile and club revisions, invalid and unauthorized settings, delete/restore conflict, racing payment and terminal claim states, duplicate exports and denied access. Hit a configured rate limit and waited for its window. |
| Latency mode | 1 passed after fixture correction | Member profile API sampled directly over HTTP. The harness labels the engine Chromium but this case does not launch a browser. |
| TypeScript, ESLint, Prisma validation | PASS | Production build generated 68 static pages. Lint also reran after test and backup edits. Final smoke and staging scripts checked separately. |
| Dependency inventory | PASS for the query | npm reported zero known production dependency findings across all severities for this lockfile at execution. No claim about undisclosed issues or dev dependencies. |
| Running service | PASS | Local startup reported Garnet 2.2.15, Redis interface 7.4.3, local S3 write/read and anonymous denial. HTTP 200 on live, health and readiness, with alive true, database ok and ready true respectively. Liveness returned no-store. Health and readiness included CSP. |
| Standalone smoke | PASS after correction | Independent loopback server, live and health 200, incomplete dependencies yielded readiness 503, unauthenticated dashboard redirected to the same origin sign-in page with its return path, protected API 401. The smoke script uses its existing isolated memory limiter solely for this degraded configuration. Worker and latency tests use Garnet. |
| Deployment preflight | FAIL as expected, exit 1 | Development environment lacks release secrets and verified provider inputs, has placeholder keys and loopback services, and lacks production mode and HTTPS origin. This is a real release blocker. |
| Hosted checks | BLOCKED | Docker CLI unavailable on PATH. No container build, hosted CI run, HTTPS staging verification, external provider delivery, external webhook receiver, scanner, off-site restore or alert routing tested. |

## Restore evidence

- The development source was read only. `check-local-integrity.mjs` returned NO DATA for two organizations, zero posted journals and zero audit rows. This is insufficient for financial certification.
- Final development archive 307,609 bytes. Restored 15 migrations and 76 public tables. Source snapshot counts and aggregate row checksums matched for the 11 selected tables. No journal or audit evidence could be inferred from the empty records.
- A separate populated fixture was created by the risk workflows in a disposable database. The 285,073-byte archive restored into another private temporary cluster with 15 migrations, 76 public tables, **3 posted journals, zero imbalances, 12 audit rows and zero broken sequence links**. The same 11 table comparisons passed. Prisma migration status exited successfully.
- Compared organizations, users, memberships, platform admin grants, transactions, ledger entries, journals, journal lines, reimbursements, audit logs and documents. A read-only repeatable snapshot fed both the count/checksum queries and pg_dump. Aggregate checksums detect accidental differences and are not signature verification. Journal checks require at least two lines and equal debit and credit per posted journal. Sequence and previous hash linkage do not reauthenticate signatures. Object bytes, ownership, grants, provider recovery times and key restoration remain separate checks.
- The temporary drill removes only its own scratch directory after stopping its private recovery server. No persistent backup was created by these tests.

## Timing evidence

| Local case | Measurement |
|---|---|
| GET /api/profile, one warmup, 100 requests, 4 concurrent clients | P50 36.9 ms, P95 51.6 ms, P99 143.5 ms, maximum 153.9 ms, 96.7 responses/s. All 100 responses returned 200 and identity data. Nearest rank, includes JSON parsing. |
| CSV worker batch and concurrent profile | 1,063 ms and 857 ms |
| Excel worker batch and concurrent profile | 333 ms and 61 ms |
| PDF summary worker batch and concurrent profile | 161 ms and 21 ms |

An initial latency test failed its HTTP 200 assertion after provisioning three roles. The response code was not captured in that attempt. The revised fixture creates only the measured Member and reports non-200 status without retries. No limiter thresholds changed. The first standalone check expected the old /login destination. Its corrected assertion now checks /sign-in and the dashboard return path. The slow concurrent CSV sample warrants staging measurement. Neither this short run nor a single host establishes sustainable capacity.

## Commands

These are the executed command lines grouped for reuse. Run from the project root in PowerShell with development infrastructure available. Before building, the local launcher-managed web and worker processes were stopped after checking their PID and command line. No general process kill was used. Run isolated cases sequentially in a fresh shell.

```powershell
npm.cmd run build
.\scripts\start-local.ps1
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run db:validate
node tests/support/run-tests.cjs --test tests/unit/engineering.test.ts tests/unit/infrastructure.test.ts
npm.cmd audit --omit=dev --audit-level=critical --json
node --import tsx scripts/route-inventory.ts
npm.cmd run smoke:standalone
node_modules\.bin\eslint.cmd scripts/smoke-standalone.mjs scripts/staging-health.mjs
node --check scripts/staging-health.mjs
node --env-file=.env scripts/check-local-integrity.mjs
```

Independent local recovery shell

```powershell
$env:FLOW_BACKUP_NONPROD="true"
$env:FLOW_BACKUP_TEMP_CLUSTER="true"
npm.cmd run backup:drill
```

Worker and disposable database cases

```powershell
$env:PG_BIN_DIR=(Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS="true"
$env:FLOW_WORKER_ONLY="true";npm.cmd run test:isolated
Remove-Item Env:FLOW_WORKER_ONLY
$env:FLOW_CLOSURE="true"
$env:FLOW_BROWSER="chromium"
$env:FLOW_GAPS="true"
$env:FLOW_CASE="files"
npm.cmd run test:isolated
$env:FLOW_CASE="latency"
npm.cmd run test:isolated
$env:FLOW_RESTORE_FIXTURE="true"
$env:FLOW_CASE="risks"
npm.cmd run test:isolated
```

Read-only release check and equivalent local probes

```powershell
$env:FLOW_DEPLOYMENT_PREFLIGHT="true"
node scripts/deployment-preflight.mjs
node -e "Promise.all(['health/live','health','health/readiness'].map(async x=>{const r=await fetch('http://localhost:3000/api/'+x);const b=await r.json();console.log(x,r.status,b.alive??b.status??b.data.ready,r.headers.get('cache-control'),!!r.headers.get('content-security-policy'))}))"
```

## Changed files

| Scope | Repository paths |
|---|---|
| Recovery | `scripts/backup-drill.mjs` |
| Probes and operational checks | `src/app/api/health/live/route.ts`, `src/app/api/health/route.ts`, `src/proxy.ts`, `Dockerfile`, `docker-compose.yml`, `nginx/nginx.conf`, `scripts/staging-health.mjs`, `scripts/smoke-standalone.mjs`, `scripts/deployment-preflight.mjs` |
| Retry, privacy, timeouts and worker summaries | `src/server/jobs/job.service.ts`, `src/server/jobs/worker.service.ts`, `src/server/reports/export-pipeline.service.ts`, `src/app/api/jobs/worker/route.ts`, `scripts/worker.mjs` |
| Webhook controls | `src/app/api/webhooks/route.ts`, `src/server/webhooks/destination.ts`, `src/server/webhooks/webhook.service.ts` |
| Tests | `tests/unit/engineering.test.ts`, `tests/support/local-workflows.mjs`, `tests/support/isolated-dependencies.mjs`, `tests/support/frontend-closure.mjs` |
| Inventory and reports | `scripts/route-inventory.ts`, `docs/FRONTEND_ROUTES.md`, `docs/PRODUCTION_ENGINEERING_AUDIT.md`, `docs/PRODUCTION_READINESS.md`, `docs/PRODUCTION_TEST_RESULTS.md` |
