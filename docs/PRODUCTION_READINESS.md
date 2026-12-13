# FLOW release requirements

## Render staging | 14 December 2026

**Hosted deployment NO-GO.** Render is the selected staging provider. Use the [Render guide](RENDER_DEPLOYMENT_GUIDE.md), [variable inventory](RENDER_ENVIRONMENT_VARIABLES.md) and [Blueprint](../render.yaml). Local schema and isolated runtime tests passed. Provider validation, budget approval, HTTPS, managed data, email, storage, monitoring and hosted recovery checks remain open.

For Render, use the native web service with a private secondary listener, two background workers, managed PostgreSQL and Key Value. The job worker includes scheduling. Only liveness is public among health endpoints. Run the detailed readiness and operations check inside the monitor. The platform issues TLS certificates and supplies internal service references. Do not load Compose credentials or use the self-hosted Compose workflow for Render.

## Previous Compose deployment reference

## Staging operations update

**Staging deployment NO-GO.** Follow the [isolated staging guide](STAGING_DEPLOYMENT_GUIDE.md) and [monitoring runbook](OPERATIONS_AND_ALERTING.md). The [latest focused evidence](PRODUCTION_TEST_RESULTS.md) covers local failures and recovery. Hosted checks are outstanding. The proposed objectives require operator review.

The additional staging settings in [the template](../.env.staging.example) are FLOW_STAGING_PROJECT, FLOW_MONITOR_SECRET, FLOW_ALERT_WEBHOOK_URL and FLOW_STAGING_BACKUP_REFERENCE. Reserve the last for release approval. Use a private operations/readiness.txt marker and a separate alert receiver. Keep the monitor on the internal network and add an external check for total host loss. The monitor reports application, worker, database, email, storage, dead jobs and backlog. It does not replace managed uptime monitoring.

- [ ] Assign operational owners and approve the five proposed service objectives.
- [ ] Verify real receiver acceptance and human escalation, alert recovery and missing-sample detection.
- [ ] Obtain a green staging CI check, verified recoverable target, provider connectivity and isolated release authorization before deployment.

13 December 2026 | Local operation **GO** | Production deployment **NO-GO**

Use the [engineering audit](PRODUCTION_ENGINEERING_AUDIT.md) and [execution evidence](PRODUCTION_TEST_RESULTS.md). Release requires an approved owner, staging evidence and rollback window. No staging or production deployment was performed.

## Runtime boundary

One Next.js standalone service and one long-running `node scripts/worker.mjs` process are sufficient for initial staging. The worker calls the scheduler, drains PostgreSQL jobs and writes a Redis heartbeat. Keep PostgreSQL authoritative for financial and job state. Isolate the web and worker network, database, Redis, secrets, object storage, sender, backup targets and test accounts per environment. Never mount the development .env, local mailbox or local identity tools in a hosted runtime.

## Environment inventory

Provide secrets through the host secret manager. Apply distinct high-entropy values per environment and purpose. Use at least 32 characters for the six signing and encryption secrets checked by the preflight. Document the owner, rotation and recovery procedure for each key. Preserve access to keys needed to verify history or decrypt previously encrypted material.

| Scope | Variable names and required behavior |
|---|---|
| Application | `NODE_ENV` production, `NEXT_PUBLIC_APP_URL` canonical HTTPS origin at build and runtime, `FLOW_ENVIRONMENT` matching environment, `FLOW_DEV_AUTH` and `FLOW_ALLOW_DEMO_SEED` both false. `FLOW_EMAIL_TRANSPORT` must never select local capture. Leave local fixture flags unset. |
| Identity | `BETTER_AUTH_SECRET`, `CSRF_SECRET`, `FLOW_REGISTRATION_APPROVAL_EMAIL`, `FLOW_REGISTRATION_ORG_ID`. Confirm registration workspace is active and intended for public Members. Preserve MFA, secure cookies and server-side workspace checks. |
| Persistence | `DATABASE_URL` runtime role and `DIRECT_URL` direct migration endpoint. Verify TLS, database identity, least privilege, pool budget across processes and independent backup role. Base Compose additionally requires `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`. Its local database service is not managed point-in-time recovery. |
| Worker | `FLOW_WORKER_SECRET` shared only with server and worker, `FLOW_INTERNAL_URL` private verified origin, `FLOW_RATE_LIMIT_BACKEND` redis, `REDIS_URL` isolated endpoint. Use authenticated encrypted connections across network trust boundaries. Optional `FLOW_WORKER_BATCH_SIZE`, `FLOW_WORKER_POLL_MS` and `RATE_LIMIT_REQUESTS_PER_MINUTE` require load review. |
| Data protection | `STORAGE_SIGNING_SECRET`, `AUDIT_SIGNING_KEY`, `INTEGRATION_ENCRYPTION_KEY`. Keep sensitive changes out of application logs. |
| Private files | `S3_ENDPOINT` HTTPS, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. Scope rights to the designated bucket. Require encryption, versioning, anonymous denial and exact origin CORS. Verify quarantine and cleanup rules. The 24-hour export download window does not delete stored files. |
| Document processors | `CLAMAV_URL` for scanning before normal release of uploaded documents. Set `OCR_PROVIDER_URL` and optional `OCR_PROVIDER_TOKEN` only for approved OCR. Verify TLS and behavior during unavailable or rejected processing. |
| Delivery | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`. Verify domain ownership, SPF, DKIM and DMARC posture, sender authorization, bounce handling, actual receipt, and reset and verification links. |
| Optional webhook delivery | `FLOW_WEBHOOK_HOSTS` defaults to disabled. Supply comma-separated exact operator-controlled DNS names. Existing destinations must also qualify. HTTPS, default port, no user credentials, query or fragment. Review existing queued deliveries before enabling. Restrict outbound DNS and network routes, including private and metadata destinations. A name allowlist alone cannot enforce resolved IP policy. |
| Validation and staging | `FLOW_DEPLOYMENT_PREFLIGHT`, `COMPOSE_PROJECT_NAME`, `FLOW_STAGING_ORIGIN`, `FLOW_STAGING_DB_HOST`, `FLOW_STAGING_DIRECT_DB_HOST`, `FLOW_STAGING_DB_NAME`, `FLOW_STAGING_REDIS_HOST`, `FLOW_STAGING_BUCKET`, `FLOW_TLS_CERT_FILE`, `FLOW_TLS_KEY_FILE`, `FLOW_STAGING_TEST_EMAIL`, `FLOW_STAGING_ORG_ID`, `FLOW_STAGING_OTHER_ORG_ID`. `FLOW_APPROVED_STAGING_ORIGIN` belongs only to an explicitly authorized staging release. |

Use `FLOW_DEPLOYMENT_PREFLIGHT=true npm run deployment:preflight` in an isolated release shell without development files. It checks required settings and selected Compose properties. It cannot prove remote TLS, service identity, bucket privacy, sender approval, or strong independent secrets. Base nginx listens on HTTP and is unsuitable as public ingress. Staging adds TLS. Terminate HTTPS at a trusted ingress, replace untrusted forwarding headers, restrict direct app and worker access, test SSE and verify secure headers, cookies and origin checks. Budget provider network protection according to exposure. No dedicated cluster orchestrator or bank integration is required.

## Migration, recovery and rollback

1. Inventory the target and run `npx prisma migrate status`. Inspect pending SQL for locks, defaults, irreversible effects and old-version compatibility. Capture recoverable database and private object versions first. Agree on maximum tolerable data loss and downtime with the club operator.
2. Use one migration runner and `npx prisma migrate deploy` after review. The staging overlay includes a migration service. Verify migration state, record counts, tenant linkage, posted balances, reversals and audit continuity before allowing writes.
3. For a bad application release, stop worker dispatch and isolate writes. Revert to the previous immutable image only with compatible schema and payloads. Otherwise prepare a reviewed forward fix. Never reset or rewrite posted journals.
4. Enable encrypted automated database backups and point-in-time recovery. Assign an owner for retention, key escrow, out-of-account protection, restore cadence and expiry alerts. Require a documented retention interval and a quarterly isolated rehearsal before release.
5. Restore into a fresh isolated target. Compare snapshot counts, row checksums, journal balances, audit chain and signatures, migration history and object hashes. Recover matching private object versions and encryption keys. Keep email and outbound delivery disabled during rehearsal. Record actual recovery time and recoverable timestamp. Require approval before switching traffic.
6. The local temporary drill uses `FLOW_BACKUP_NONPROD`, `FLOW_BACKUP_TEMP_CLUSTER` and optional `PG_BIN_DIR`. It refuses a production runtime. Keep `FLOW_BACKUP_RESTORE_URL` and `FLOW_BACKUP_CREATE_RECOVERY_DB` unset for this mode. The local archive is temporary and requires protected local disk. No local drill replaces managed backups.

## Detection and response

- Use `/api/health/live` for process checks, `/api/health` for the database probe, and `/api/health/readiness` for serving status. Verify HTTP status and response body. Monitor mail and storage separately because readiness checks configuration for these providers.
- Collect worker.batch, worker.tick_failed, job.failed, job.renewal_failed and webhook.outbox_failed events. Monitor oldest queued age, retries, terminal jobs, backup age, HTTP error rates, latency percentiles, connection counts and scanner backlog. Restrict log access and avoid payload capture.
- Proposed initial alerts pending operator approval include two missed readiness intervals, any new DEAD job, any financial imbalance or audit break, and backup age beyond the approved schedule. Test routing to a named primary and backup contact. No pager integration or approved availability objective is evidenced.
- On heartbeat loss investigate worker connectivity and progress. The heartbeat expires after 30 seconds. A slow batch can exceed this interval. The stale lease check uses ten minutes. Review any uncertain provider outcome and existing journal or delivery identifiers before authorizing a retry. Never bulk-replay terminal jobs. Record incident impact, corrective actions, owner and review date using `docs/incident-response.md`.

## Staging acceptance gates

- [ ] Provider access, DNS, TLS, private network, isolated data destinations and monitored secrets confirmed. Hosted CI green and immutable images available.
- [ ] Run `sh scripts/staging.sh check` with the approved environment, validate Compose and verify the migration runner on disposable data. Deploy only under separate authorization.
- [ ] Verify `sh scripts/staging.sh health`, edge headers, active worker and scheduler, rate limiting, host restart and recovery under delayed requests.
- [ ] Run `npx --no-install tsx scripts/staging-providers.ts storage` and the same command with `email`. Verify private access and actual inbox receipt independently.
- [ ] Run `node scripts/staging-roles.mjs` with the controlled identities in `docs/DEPLOYMENT_GUIDE.md`. Verify registration, MFA, organization denial, independent approvals, single posting, reports and authorized document downloads.
- [ ] Test restore and rollback, operator alerts and sustained workload against agreed objectives. Keep production closed until recorded evidence and release authorization exist.
