# FLOW isolated staging deployment

## Render staging | 14 December 2026

**Hosted deployment NO-GO.** Render is the selected staging provider. Use the [Render guide](RENDER_DEPLOYMENT_GUIDE.md), [variable inventory](RENDER_ENVIRONMENT_VARIABLES.md) and [Blueprint](../render.yaml). Local schema and isolated runtime tests passed. Provider validation, budget approval, HTTPS, managed data, email, storage, monitoring and hosted recovery checks remain open.

For Render, use the native web service with a private secondary listener, two background workers, managed PostgreSQL and Key Value. The job worker includes scheduling. Only liveness is public among health endpoints. Run the detailed readiness and operations check inside the monitor. The platform issues TLS certificates and supplies internal service references. Do not load Compose credentials or use the self-hosted Compose workflow for Render.

## Previous Compose deployment reference

13 December 2026 | **NO-GO for deployment** | Preparation only

No external resources were created. The existing Compose topology is the starting point. No provider or DNS name has been selected. Run this procedure only on a dedicated non-production host with approved staging credentials. Use [the staging template](../.env.staging.example), [release requirements](PRODUCTION_READINESS.md) and [operations runbook](OPERATIONS_AND_ALERTING.md) together.

## 1. Provision and isolate

| Requirement | Evidence to record before the release |
|---|---|
| Linux host | Dedicated host or VM with Docker Engine, Compose v2, Node 22, npm, Bash, trusted outbound HTTPS and accurate time. Allow inbound HTTPS only plus restricted administration. Keep database, Redis, web port 3000 and monitor endpoints private. |
| DNS and TLS | Operator-owned staging hostname resolving to the host. Use the exact HTTPS origin without path or trailing slash in NEXT_PUBLIC_APP_URL and FLOW_STAGING_ORIGIN. Supply readable full-chain and private-key file paths outside the checkout. nginx/staging.conf uses TLS 1.2/1.3. Test certificate renewal, redirect policy and public denial of /api/jobs/. |
| PostgreSQL | Separate PostgreSQL 16 instance or isolated Compose service and fresh volume. Record host, database identity, access roles and backup destination. Use POSTGRES_USER, POSTGRES_PASSWORD and POSTGRES_DB for initial Compose creation. Provision separate runtime and migration roles privately before application startup. Do not use the bootstrap superuser as the web credential. |
| Redis | Dedicated Redis 7 service with persistent append-only storage, or a verified compatible isolated instance. Local Garnet evidence is insufficient for the chosen host. Restrict network access and use authenticated TLS for remote service connections. Never share development or production keys. |
| Object storage | Separate S3-compatible HTTPS endpoint, region, private bucket, restricted key pair, bucket encryption, versions, private ACLs, quarantine and retention. CORS is limited to the staging origin and required GET, HEAD, PUT and signed content headers. |
| Email | Separate Resend key, verified sending domain, approved From address and controlled staging mailbox. Verify SPF, DKIM and DMARC. Restrict recipients to controlled test identities. Local capture is disabled. |
| Monitoring | Independent HTTPS JSON receiver, primary and backup contacts, external HTTPS probe, protected log collector and missing-sample alert. Set a unique FLOW_MONITOR_SECRET and private FLOW_ALERT_WEBHOOK_URL. |
| Identity and files | Fresh auth, signing and encryption secrets, controlled approval mailbox, authorized registration workspace, two separate test organizations and nine controlled identities. Verify scanning before enabling trusted document processing. Leave unapproved OCR and webhook destinations disabled. |

## 2. Prepare the environment

Use a clean trusted checkout without development .env files. On the staging host prepare a root-managed, restricted, Bash-compatible environment file at `/etc/flow/staging.env` using the template's **names**. Supply values privately and quote them safely. Only the trusted runner should read it. Never source a file writable by untrusted jobs. Do not print environment dumps, resolved Compose output, signed URLs or request headers. Node, Docker and runner administrators have sensitive privileges.

- The independently recorded FLOW_STAGING_PROJECT and COMPOSE_PROJECT_NAME must match a unique project with new volumes. Verify the destination inventory before starting any services. These comparisons alone cannot establish ownership or prevent a misconfigured environment from pointing at the wrong host.
- DATABASE_URL and DIRECT_URL must target the approved database named by FLOW_STAGING_DB_NAME and POSTGRES_DB. Set FLOW_STAGING_DB_HOST and FLOW_STAGING_DIRECT_DB_HOST to the exact URL host including any explicit port. Internal Compose DNS is postgres on 5432. REDIS_URL and FLOW_STAGING_REDIS_HOST likewise use the same host and explicit port, normally redis on 6379. Never use localhost from another container. The supplied overlay starts local service containers even when using remote URLs. Review this topology before using managed substitutes.
- FLOW_STAGING_BUCKET must equal S3_BUCKET. Provision one private, inert object named `operations/readiness.txt` with exactly the 13 ASCII bytes `FLOW-ready-v1` and no newline. Exempt it from export cleanup. Verify anonymous GET denial and authorized access. The monitor reads this marker and never writes to it.
- Set FLOW_REGISTRATION_ORG_ID only for a dedicated approved club. If starting from an empty database, migrate and complete authorized administrative onboarding privately before opening registration. Do not copy real accounts, financial history or production secrets. Rebuild after changing the public origin.
- Keep FLOW_APPROVED_STAGING_ORIGIN and FLOW_STAGING_BACKUP_REFERENCE empty until a release is approved. Store the receiver URL only in the protected environment. The Compose overlay passes it only to the monitor.

## 3. Check before starting

From the trusted checkout, install the locked dependencies before loading credentials. The following checks validate configuration and do not deploy.

```bash
npm ci --ignore-scripts
set -a
source /etc/flow/staging.env
set +a
sh scripts/staging.sh check
```

Check the resulting host inventory independently. Verify PostgreSQL connectivity, current database, role permissions, migration history, Redis PING and expiry, domain ownership, TLS, private storage and receiver routing. Use the provider tools from the appropriate private network. The check command runs validation and Compose configuration checks only.

For first-time container provisioning, start only postgres and redis after the isolation review, using the same project and Compose files as the release. Create approved roles and grants through a secured administrator session. Confirm volume identity and backup policy before proceeding.

```bash
docker compose --env-file /dev/null -f docker-compose.yml -f compose.staging.yml up -d postgres redis
```

## 4. Recoverability and release

1. Review every pending migration against the current staging schema and the previous application version. Record counts for users, memberships, documents, transactions, ledger, journals and audit history. Freeze writes and stop competing dispatch during a migration window.
2. Capture an encrypted backup or managed recovery point and matching object versions. Verify restoration into a separate new database, schema and migration history, linked audit sequence and signatures, balanced journals and document hashes. For a genuinely empty target record verified empty-target approval. Store only the evidence reference in FLOW_STAGING_BACKUP_REFERENCE. The script checks presence, not the truth of this record.
3. The manually dispatched `.github/workflows/staging.yml` defaults to check. Use a protected default branch, a GitHub staging environment with required reviewers and branch restrictions, and a trusted dedicated Linux runner labeled `flow-staging` with Docker access. Do not run PR jobs on that host. The workflow checks the push CI result for the exact commit, runs monitor tests and shell validation, serializes staging runs and reads host configuration outside the checkout.
4. For an authorized release only, set FLOW_APPROVED_STAGING_ORIGIN to the reviewed staging origin and dispatch deploy. The equivalent on-host command is `sh scripts/staging.sh deploy`. The migrate container runs `prisma migrate deploy` before web startup. The script checks migration status, public HTTPS health and internal operational status. Remove the release approval values after the window.
5. On failure, block access and investigate before restarting dispatch. Preserve all evidence and data. Restore a compatible previous image only if safe with the migrated schema. Otherwise review a forward correction or recover into a separate target. Never reset, overwrite or force a migration state to obtain a green check.

## 5. Acceptance after authorized deployment

```bash
sh scripts/staging.sh health
docker compose --env-file /dev/null -f docker-compose.yml -f compose.staging.yml exec -T monitor node scripts/check-operations.mjs
docker compose --env-file /dev/null -f docker-compose.yml -f compose.staging.yml exec -T monitor node scripts/operations.mjs --test-alert
```

The last command sends a real test event. Obtain receiver authorization first. Record human receipt, escalation and resolution. Exercise controlled outages and recovery only on disposable resources.

On a trusted acceptance workstation with full development dependencies and approved staging-only inputs, run

```bash
npx --no-install tsx scripts/staging-providers.ts storage
npx --no-install tsx scripts/staging-providers.ts email
node scripts/staging-roles.mjs
```

The storage probe leaves a test artifact under acceptance/. Use an approved lifecycle rule. Confirm actual inbox receipt privately and test verification and reset links. The role test needs FLOW_STAGING_ORG_ID and FLOW_STAGING_OTHER_ORG_ID, graphical Chromium and human MFA. Confirm independent approvals, reimbursement settlement, balanced posting, cross-club denial, private attachments, export downloads, worker restart, audit continuity and backup recovery. Keep evidence separate from production.

**Exit condition** ? record actual outcomes and owners for every gate. A green build or configuration check alone cannot authorize the first staging release or production.
