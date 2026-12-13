# FLOW on Render | isolated staging

14 December 2026 | **Local Blueprint checks passed. Hosted deployment unverified and NO-GO.**

The [FLOW repository](https://github.com/Kiran007734/Treasurey_management_platform) contains package.json, prisma/, scripts/ and [render.yaml](../render.yaml) at its root on `main`. GitHub reported public visibility at publication. Before connecting Render, confirm repository visibility with the owner and meet the private-source requirement for staging. Keep the same repository and review the impact before changing visibility. Check the selected commit and CI results. Exclude private environment files, keys, archives, logs and generated artifacts. Publishing source does not authorize deployment.

## Proposed resources

All names are proposed Blueprint identifiers. Check for collisions before creating anything. Singapore is a suggested region for proximity to India, subject to data residency, availability and cost review. Keep the services in one isolated staging environment. Use an independent workspace or enable private network isolation from other environments. Same-region routing alone does not isolate other workloads.

| Resource | Type and proposed plan | Responsibility |
|---|---|---|
| flow-staging-web | Web, standard | Next.js standalone, private service routes and the sole migration owner |
| flow-staging-worker | Background worker, starter | Scheduler, bounded PostgreSQL job processing and Redis heartbeat |
| flow-staging-monitor | Background worker, starter | Private probes and approved alert receiver |
| flow-staging-postgres | PostgreSQL 16, basic-1gb | Dedicated flow_staging database, jobs and financial records |
| flow-staging-kv | Key Value, 256mb | Rate limits and heartbeat, noeviction |

These are paid choices requiring budget approval. There is no separate cron service. The worker invokes scheduler, worker and heartbeat in sequence. Run one instance of each process initially. Private monitoring needs to survive failure of the job loop, so it has a separate worker. The queue of record remains PostgreSQL.

### Commands

All compute services use the Render native Node 24 runtime. The existing Docker runner includes the standalone app but lacks the Prisma CLI and migration tree. The native build retains the CLI from dev dependencies for pre-deploy. The build copies public assets and static chunks like the existing Docker build. Neither Compose nor GitHub's self-hosted Compose workflow deploys this Blueprint.

| Service | Build | Pre-deploy | Start |
|---|---|---|---|
| Web | `npm ci --include=dev && npm run db:generate && npm run build && node scripts/render-assets.mjs` | `node scripts/render-migrate.mjs` | `node scripts/render-web.mjs` |
| Worker | `node --check scripts/worker.mjs && node --check scripts/internal-origin.mjs` | None | `node scripts/worker.mjs` |
| Monitor | `node --check scripts/operations.mjs && node --check scripts/internal-origin.mjs` | None | `node scripts/operations.mjs` |

## Network and storage

- The launcher binds Next's standalone server to 0.0.0.0 on Render's PORT. A secondary listener on private port 10001 accepts only six operational routes and liveness. It forwards to loopback with a random per-boot proof. The primary listener rejects direct requests to jobs, detailed health and readiness with 404 in Render mode. Worker and monitor credentials remain independently checked. Retain the default public port and reserve 10001 for private communication. See [Render port binding](https://render.com/docs/web-services#port-binding) and [private networking](https://render.com/docs/private-network).
- The worker and monitor use the web service's private hostname via fromService.host. They never need the database or storage password. The bridge uses HTTP inside the private network. Keep it isolated, and review additional in-transit encryption if required by organizational policy.
- Internal connectionString references supply the Postgres and Key Value URLs. Both have empty public IP allowlists. The database URL currently represents the managed database user for runtime and migrations. Review least privilege and separate these credentials before production. No connection pooler is assumed. Never print resolved environment values.
- Render health checks use `/api/health/live`. Detailed readiness depends on the worker heartbeat and is private to prevent a startup dependency cycle. An HTTP 200 from liveness does not certify the release. The public monitor should poll only liveness and the primary pages.
- Keep all documents, receipts, exports and backups off the ephemeral service filesystem. Provide private, encrypted and versioned external S3-compatible storage, exact staging-origin CORS, restricted credentials, quarantine, retention and anonymous denial. Provision `operations/readiness.txt` containing exactly the ASCII bytes `FLOW-ready-v1` without newline. Keep it outside expiration rules. Export access expiry does not remove stored objects.
- Configure Resend for a verified domain, controlled staging recipients and a verified sender. Provide the HTTPS scan service and private operator receiver. See [all environment inputs](RENDER_ENVIRONMENT_VARIABLES.md).

## Release procedure for an authorized future window

1. Confirm paid resource choices, workspace isolation, trusted Git branch and commit, DNS and canonical HTTPS origin. Use a known staging hostname before the build. Verify Render's TLS certificate and redirect behavior. Confirm the host does not point to production.
2. Validate with `python scripts/validate-render.py` from the project root using Python with PyYAML and jsonschema. This downloads the [official schema](https://render.com/schema/render.yaml.json) and validates locally. Then use `render blueprints validate render.yaml` with an approved authenticated CLI and selected staging workspace. See [Render Blueprint reference](https://render.com/docs/blueprint-spec). Resolve pricing, unsupported plans, name collisions and any API validation errors before approval.
3. Review all pending SQL and compatibility with the currently running app. For a fresh target record explicit empty-target authorization. Otherwise freeze writes and worker dispatch, take an encrypted backup or point-in-time recovery reference and preserve matching object versions and signing keys. Rehearse recovery into an independent database and compare migration status, critical counts, posted balances, audit chains and document hashes. Set FLOW_STAGING_BACKUP_REFERENCE to the current evidence reference. The deployment check tests its presence only.
4. In the Render Blueprint review, inspect every proposed resource and secret reference. Commit-triggered deploys and previews are off. **Creating or synchronizing a Blueprint can provision and deploy resources.** Disable automatic Blueprint sync separately and do not apply until authorized. The application pre-deploy step runs on a paid web service. It validates the environment and internal connection shapes, then invokes `node node_modules/prisma/build/index.js migrate deploy` followed by `node node_modules/prisma/build/index.js migrate status`. It suppresses raw connection diagnostics. If the provider returns unexpected host formats, investigate privately before proceeding. Never force migration history.
5. Verify the web deployment before accepting worker traffic. Service references do not guarantee operational readiness or synchronous rollout. Confirm both workers run the reviewed revision. Monitor the first scheduler tick, worker completion and private health. For a new database, onboard the controlled club through authorized administration, then set FLOW_REGISTRATION_ORG_ID and verify public Member registration. Restrict public access to controlled testers until acceptance.
6. In the monitor service shell run `node scripts/check-operations.mjs`. Require private readiness, an authenticated aggregate snapshot, private marker read and no overdue or terminal failures. With separate receiver authorization run `node scripts/operations.mjs --test-alert` and verify human acknowledgement.
7. From a trusted staging-only acceptance shell set FLOW_RENDER_STAGING to true, FLOW_ENVIRONMENT to staging and the origin variables as documented. Run `node scripts/staging-health.mjs`. Require public HTTPS liveness and denial of internal routes. Run `npx --no-install tsx scripts/staging-providers.ts storage` and `npx --no-install tsx scripts/staging-providers.ts email` with authorized provider inputs. Verify private bytes, anonymous denial, real inbox receipt and verification and reset links. Run `node scripts/staging-roles.mjs` with controlled identities and MFA. Verify tenant denial, approvals, reimbursement, single posting, documents and reports.
8. On failure, stop dispatch and restrict access. Preserve the failed deployment and evidence. Restore the last compatible application revision or prepare a reviewed forward correction. Never roll back schema blindly or overwrite a live database. Recover data only into an isolated target, reconcile before cutover and record actual recovery time and data-loss window.

## Local validation evidence

- Published schema and repository checks passed. The validator checks five resources, matching region, private datastore references, service commands, credential wiring and disabled automatic code deploys.
- A clean Windows copy without .env used Node 24.14.1, a reserved invalid test origin and `npm ci --include=dev --no-fund --no-audit`. Prisma Client 6.19.3 generation, Next 16.4.6 build with 69 static pages and `node scripts/render-assets.mjs` succeeded. Local invocation of the guarded Render migration command exited 1 as required outside Render.
- `npm run test:isolated` with PG_BIN_DIR, FLOW_CHECK_REDIS=true and FLOW_RENDER_SMOKE=true ran against the clean standalone build. Use a fresh non-Render shell and an unused local port 10001. Isolated PostgreSQL migration deploy and status passed. Three groups passed covering public sign-in and six restricted paths, private route and monitor authentication with a marker fixture, and the scheduler/worker heartbeat with Garnet. Missing email configuration correctly left readiness at 503. Local listeners used loopback.
- `node --test tests/support/render-routing.test.mjs` passed 2 tests including simulated HTTPS route checks. `node --test tests/support/operations.test.mjs` passed 4. `npm run typecheck` and `npm run lint` passed at the project root. An initial temporary-copy lint lacked the ESLint config. Final changed staging helpers passed targeted ESLint.
- No authenticated Render validation, Linux deployment, actual managed URLs, cloud networking, external bucket, Resend, scanner, paging system or hosted recovery verification occurred. Render CLI and Docker were absent from PATH. There was no release or migration of existing data.
