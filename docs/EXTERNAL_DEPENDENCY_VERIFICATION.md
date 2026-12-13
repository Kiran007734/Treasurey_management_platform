# External dependency verification

Local verification updated 11 December 2026

Production decision **NO-GO**. The local production preflight fails, provider delivery and staging have not been verified, and critical authenticated financial workflows remain untested.

## Executed checks

| Check | Result | Scope |
|---|---|---|
| npm test | PASS, 61 tests | Includes two rollback-only PostgreSQL checks and an email transport mock. This does not establish live delivery or authenticated role workflows. |
| npm run lint | PASS | Current source tree. |
| npm run build | PASS | Production compilation and static route generation completed. |
| npm run typecheck | PASS | TypeScript project, including portal and scheduler changes. |
| npm audit | PASS | npm reported zero known dependency vulnerabilities with the patched archive reader. |
| Built-app Chromium suite | 11 passed | Public portal routes, protected boundaries, reset and challenge UI, and narrow viewport checks. |
| prisma migrate status | PASS | Local PostgreSQL reports 11 migrations and an up-to-date schema. |
| Isolated PostgreSQL and HTTP workflows | PASS | Real Better Auth sessions across seven roles, concurrent scheduling, worker retries, ledger posting, reimbursements, budgets and notifications. Redis heartbeat skipped. |
| Production preflight | FAIL | Local values do not meet production requirements. |

## Work performed

The isolated suite applies the existing migrations to a newly initialized loopback PostgreSQL cluster, provisions synthetic fixtures there, and runs the built application against it. Use `npm run build` followed by `npm run test:isolated`. Supply `PG_BIN_DIR` if PostgreSQL tools are outside PATH. The run generates ephemeral secrets and disables external email delivery.

The worker honored the actual backoff interval before a second attempt. The terminal email failure updated both the job and outbox without recording delivery. A separate failed backup job succeeded on its second attempt after a matching object became available from the local HTTP fixture. The fixture verifies the checksum and size path. Real object storage, encryption at rest and staging restore require separate evidence.

Seven distinct synthetic identities registered, verified their email through the isolated outbox, signed in, and selected their assigned portals through the CSRF-protected API. Each workspace role read its protected profile. Platform Admin read the organization administration API. Two Treasurer sessions verified transaction replay, denial for a foreign account, exactly one approval and debit ledger entry under concurrent requests, rejection without posting, a persisted approval notification, and the corresponding audit action.

Three overlapping HTTP scheduler requests and a replay produced one database job per due organization/task/window in an isolated PostgreSQL cluster. Four competing worker requests claimed the high-priority fixture once. The report scanner advances each due schedule and creates its export job in the same transaction. An hourly scan also picks up daily and weekly schedules between period boundaries.

The worker persisted a daily financial snapshot, weekly transaction features, an open budget alert, approval and sponsor reminders, and a single export dispatch. Cleanup marked an expired session record revoked and stripped expired signed query parameters from an export URL. The export row and object locator were retained. Permanent object retention is a bucket policy decision.

The local auth run registered the existing reserved test identity, denied sign-in before verification, used the app-generated callback from its isolated outbox, and established a signed session. It exercised password reset, reset-token reuse rejection, old-password rejection, session revocation, logout, authenticator enrollment, a pending MFA challenge, recovery-code sign-in and recovery-code reuse rejection. It used synthetic local data and generated per-run secrets.

The separate sessions submitted, approved and paid a Member reimbursement. Creation returns the exact minor-unit amount as a JSON string. Payment now requires a matching approved workspace payment transaction and conditionally updates an unpaid approved claim. The Club Admin created a budget and the President adjusted its category allocation. PostgreSQL retained the adjusted total and approving user. The notification SSE endpoint returned the approval notification scoped to the authenticated recipient and organization. Continuous delivery and reconnect across service restarts remain open.

A read-only aggregate on the existing development database found zero ledger entries and zero audit rows. The workflow verification above used records committed only in the disposable cluster. It provides no historical reconciliation evidence for an established organization.

The worker prevents overlapping ticks, validates its batch and polling configuration, applies a request timeout and handles termination after the current tick. Long-running jobs can cause the Redis heartbeat to expire. Recovery of jobs left in PROCESSING after a process crash remains unverified.

Email sending requires an explicitly configured sender and key, adds a stable queue-based Resend idempotency key, and records provider acceptance as SENT without claiming delivery. Provider idempotency is limited to Resend's documented 24-hour window. Existing queued messages with previously rendered titles may still contain repeated branding. The transport test uses a local mock and sends no email.

## Configuration checklist

The staging guide lists account ownership, build and runtime settings, TLS certificate paths, Compose commands, rollback steps and verification evidence required from the designated project. [Staging setup](DEPLOYMENT_GUIDE.md#staging-setup)

Set NODE_ENV, NEXT_PUBLIC_APP_URL, DATABASE_URL, DIRECT_URL, BETTER_AUTH_SECRET, CSRF_SECRET, STORAGE_SIGNING_SECRET, AUDIT_SIGNING_KEY, INTEGRATION_ENCRYPTION_KEY, FLOW_WORKER_SECRET, FLOW_RATE_LIMIT_BACKEND and REDIS_URL in the deployment secret manager. Configure S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY for document and export storage. Configure RESEND_API_KEY and RESEND_FROM_EMAIL for email. Set FLOW_DEV_AUTH and FLOW_ALLOW_DEMO_SEED to false. Compose also requires POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB. Configure FLOW_INTERNAL_URL, FLOW_WORKER_BATCH_SIZE, FLOW_WORKER_POLL_MS and FLOW_WORKER_HEARTBEAT_KEY as appropriate for workers. CLAMAV_URL and OCR_PROVIDER_URL with OCR_PROVIDER_TOKEN depend on the selected document-processing services.

The local preflight reports missing Better Auth, S3 and Resend settings, placeholder signing and worker secrets, missing Redis rate-limit selection, and local database, Redis and application URLs. This is a local configuration assessment and does not inspect a staging secret manager.

## Owner involvement and remaining verification

- Identify the authorized FLOW staging hosting project, HTTPS domain, database, Redis service and secret manager. Provision or grant access without sharing secret values in chat.
- Identify an authorized test mailbox and configure a verified Resend sender domain and API key privately. Verify receipt of verification, reset and notification emails.
- Provide the authorized S3-compatible bucket and credentials privately. Configure required scanner and OCR services.
- Provision controlled test identities for seven roles and complete private MFA or ownership checks when required. Run authenticated tenant-isolation and concurrent transaction, approval, reimbursement, budget, ledger and notification workflows.
- Run the isolated suite with `FLOW_CHECK_REDIS=true` and an approved Redis executable, then verify the deployed Redis heartbeat, failover, interrupted-job recovery and real-time multi-session delivery. Windows Application Control blocked execution of the portable Redis binary here. The database-backed run used the local memory limiter.
- Deploy to the designated staging project and verify HTTPS, migrations, health, email, Redis, backups, monitoring and authenticated workflows. Production publication requires the separately specified approval.

No staging deployment, live provider delivery, production deployment or production readiness is established by this report.

## External staging acceptance

On 11 December 2026, the local rerun passed 61 of 61 automated tests, 11 of 11 Chromium checks, lint, typecheck and the production build. The isolated PostgreSQL suite passed all seven role sign-ins, competing approvals, tenant denial, ledger and audit checks, reimbursements, budgets and notification assertions with the memory rate limiter. The separate real-Redis run exited at Redis startup. Both Compose YAML files parsed, and static assertions confirmed the startup dependencies, private data-service ports and TLS mounts. Docker runtime validation is pending. Staging preflight rejected the unset staging configuration, and the provider, role and health commands rejected a missing target before contacting a provider.

The deployment guide includes executable checks for HTTPS readiness, signed S3 upload and byte-for-byte download, a Resend inbox receipt, and authenticated staging finance workflows across two dedicated organizations. The Redis integration test kills the isolated worker, observes heartbeat expiration and starts a replacement that must finish a queued job exactly once. This exercises process replacement with queued work. Recovery of a job already marked PROCESSING still requires separate evidence. Live results remain pending until these checks run on their designated targets.
