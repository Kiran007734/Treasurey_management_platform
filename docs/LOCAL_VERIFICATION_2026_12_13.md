# FLOW local verification - 13 December 2026

The local web service, scheduler, worker, SMTP inbox and object store are development services. Production release remains **NO-GO**.

## Repeatable Windows checks

From the directory containing package.json, run PowerShell with the existing project configuration. Keep the local inbox private. It captures verification mail for all test roles.

~~~powershell
.\scripts\start-local.ps1
(Invoke-RestMethod http://localhost:3000/api/health/readiness).data
.\scripts\local-identities.ps1 -Verify
node tests/support/local-mailbox-check.mjs
node --env-file=.env scripts/check-local-integrity.mjs
npm.cmd run db:validate
npx.cmd prisma migrate status
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
~~~

The integrity check is read-only and prints aggregate outcomes only. An empty development ledger or audit history returns exit code 1 and cannot certify historical data. This check reconciles movements and audit links. It does not verify signatures, opening balances or double-entry accounting.

Build with the FLOW web process stopped so that Windows releases build files. The isolated suite uses its own temporary PostgreSQL cluster, Redis-compatible server, SMTP capture and local storage fixture. It waits through rate limits. Its fault-injection SQL belongs exclusively to that cluster.

~~~powershell
npm.cmd run build
.\scripts\start-local.ps1
$env:FLOW_E2E_PORT="3117"
$env:FLOW_E2E_BUILT="true"
npm.cmd run test:e2e -- --workers=1
$env:PG_BIN_DIR=(Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS="true"
$env:FLOW_CHECK_PORTAL_BROWSERS="true"
npm.cmd run test:isolated
~~~

## Verified scope

- 64 unit tests passed, zero failed or skipped. Lint, typecheck, schema validation and production build passed. The development database was current with 12 migrations.
- 11 Chromium smoke tests passed. Seven distinct existing local identities opened their dashboards. All 42 selections of other roles returned HTTP 403.
- Isolated tests covered Better Auth, existing identities, MFA, session revocation, both registration stages, expiry, attempt caps, duplicate activation and SMTP password reset.
- PostgreSQL fixtures covered competing approvals, replay, foreign-account denial, rejection, reimbursements, notifications, budget changes, event finance, sponsorship commitments, document metadata and dashboard reports.
- Garnet served the Redis interface locally. Tests covered concurrent limits, expiry, scheduler overlap, worker termination and heartbeat expiry. Interrupted report processing was simulated with an aged database claim. It was separate from the live process termination test.
- Local S3 verification covered private write/read and denied anonymous reads. The mailbox browser test checks preview masking, reading, search, read filters and a synthetic multi-parameter link.

## Operational limits

Only expired scheduled-report claims are automatically retried inside the attempt budget. Review DEAD jobs and external delivery records before any manual retry. The worker renews claims every minute and checks for expiry after ten minutes. Assess external side effects before retrying any interrupted non-idempotent operation.

The existing ledger stores one account movement per transaction. Journal counterpart accounts and full double-entry reconciliation remain missing. No financial history was rewritten. The local development ledger and audit history were empty at inspection. Complete document scanning, private download through the application, full export coverage, every dashboard interaction and disaster recovery remain unverified.

## Production prerequisites

Use provider-managed secrets and separate environments. Run the configuration gate with FLOW_DEPLOYMENT_PREFLIGHT=true and node scripts/deployment-preflight.mjs in the intended environment. Local preflight failed as expected. No deployment was attempted.

- HTTPS hosting and DNS, NODE_ENV=production, NEXT_PUBLIC_APP_URL, and independent worker capacity with protected internal access.
- PostgreSQL with backups and tested recovery, DATABASE_URL and DIRECT_URL. Dedicated Redis with FLOW_RATE_LIMIT_BACKEND=redis and REDIS_URL.
- Private S3 storage with S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY. Configure CLAMAV_URL for the scanner API. Configure OCR_PROVIDER_URL and OCR_PROVIDER_TOKEN if OCR is enabled.
- Resend with a verified sending domain, RESEND_FROM_EMAIL and RESEND_API_KEY. Set FLOW_REGISTRATION_APPROVAL_EMAIL and an authorized FLOW_REGISTRATION_ORG_ID.
- Independent private BETTER_AUTH_SECRET, CSRF_SECRET, STORAGE_SIGNING_SECRET, AUDIT_SIGNING_KEY, INTEGRATION_ENCRYPTION_KEY and FLOW_WORKER_SECRET. Preserve signing and encryption keys across restarts.
- Verify provider delivery, deployed readiness, alerts, restore drills and real multi-role acceptance before release.

## Changes by area

- Ledger serialization and approval auditing in src/server/ledger/ledger.service.ts, src/server/governance/approval.service.ts, src/server/audit/audit.service.ts, src/server/security/audit-integrity.service.ts and src/app/api/approvals/route.ts.
- Claim recovery, tenant checks and scan verdict handling in src/server/jobs/worker.service.ts and src/server/documents/receipt-pipeline.service.ts. The conditional upload completion is in src/app/api/documents/[id]/upload/route.ts.
- Mailbox and local diagnostics in scripts/local-mailbox-ui.js and scripts/check-local-integrity.mjs.
- Unit coverage in tests/unit/finance.test.ts, tests/unit/infrastructure.test.ts and tests/unit/document-processing.test.ts.
- Integration checks in tests/support/isolated-dependencies.mjs, tests/support/role-workflows.mjs, tests/support/portal-browsers.mjs and tests/support/local-mailbox-check.mjs.
- This report is docs/LOCAL_VERIFICATION_2026_12_13.md. No Prisma schema changes or migrations.

Existing Better Auth sign-in, registration, MFA, recovery, role selection, portal routing, scheduler handlers and business dashboards were retained. The worker renews claims and verifies ownership before committing a result. Concurrent account movements are serialized by organization. Transaction approval writes its audit and activity records in the posting transaction. New audit signatures normalize metadata key order. Verification checks predecessor links, accepts the historical signing representation and flags the verification row limit.

Incomplete scanner replies cannot authorize a document. Document jobs check workspace, object key and lifecycle before processing. OCR and downstream analysis require approval. Configure the scanner before sending real documents and review jobs whose retry budget expired while a scan was pending. Unit tests cover the verdict and lifecycle policy. No live scanner or OCR result has been certified.

For the isolated document API test, run this after setting PG_BIN_DIR and FLOW_CHECK_REDIS as above.

~~~powershell
$env:FLOW_CHECK_DOCUMENTS_ONLY="true"
try { npm.cmd run test:isolated } finally { Remove-Item Env:FLOW_CHECK_DOCUMENTS_ONLY }
~~~

The isolated document check passed. A Club Admin obtained an upload ticket. Two concurrent completion attempts created exactly one set of three jobs and the pending download was denied. The fixture did not transfer a file to an external provider or return a scanner verdict.

## Phase decisions

| Phase | Result | Scope |
| --- | --- | --- |
| 1. Authentication and access | PASS for tested local flows | Seven roles, 42 other-portal denials, two-stage registration, MFA and recovery |
| 2. Dashboards | PARTIAL | All seven local dashboards opened at desktop and phone width. Individual controls and error states are not exhaustively covered. |
| 3. Finance | PARTIAL | Concurrent postings, ledger movement totals, approval rollback and reimbursement payment passed. True double-entry is MISSING. |
| 4. Organization and events | PARTIAL | Founder review, event budget and sponsorship commitment passed. Full invitation, revocation and settlement coverage remains. |
| 5. Documents and reporting | PARTIAL | Document API, local object store, notifications and report data tested. Provider scanning and all exports remain. |
| 6. Workers | PARTIAL | Retry, heartbeat, overlap and recovery tested. No live external delivery interrupted mid-request. |
| 7. Security and integrity | PARTIAL | Access, audit rollback and document safeguards tested. Historical verification lacks data. |
| 8. Comprehensive testing | PARTIAL | Local suites cover the critical workflows listed above. They do not prove every screen or operational failure. |
| 9. Production | BLOCKED | Preflight failed on the local configuration. Provider access and staging acceptance remain outstanding. |

The rollback test installed an audit failure trigger in the disposable PostgreSQL cluster only. With that failure active, the transaction retained its original values and neither approval nor ledger row was persisted. Concurrent income approvals produced sequential ledger entries with exact intermediate balances.

Additional changed files are src/app/globals.css and scripts/verify-local-portals.mjs. Dashboard grids now constrain table width and the platform statistics stack on small phones. The localhost test waits for transitions and checks for page overflow at 390 by 844 pixels.
