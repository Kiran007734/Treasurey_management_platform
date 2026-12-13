# FLOW production engineering audit

13 December 2026 | **Local operation GO** | **Production deployment NO-GO**

FLOW has strong local financial and access-control evidence. The largest remaining risks are recovery of real files and database contents together, provider configuration, and detecting an interrupted job before a club depends on its outcome. PostgreSQL remains authoritative. Garnet supplies Redis-compatible functions, while the durable job queue is in PostgreSQL.

## Classification counts

- IMPLEMENTED AND VERIFIED - 19
- IMPLEMENTED BUT NEEDS VERIFICATION - 5
- PARTIALLY IMPLEMENTED - 37
- MISSING - 2
- NOT REQUIRED FOR FLOW - 40
- BLOCKED BY EXTERNAL INFRASTRUCTURE - 6

These are scope decisions, not a completion percentage. Verified means the bounded behavior named in that row ran locally or has specific prior evidence. An unverified configuration has no runtime credit. A shared evidence key identifies implementation locations and tests for each row. For exclusions the key identifies the existing simpler mechanism or deployment boundary. No tests of excluded infrastructure were implied.

## Ranked decisions

| Priority | Risk and reason | Action and residual work |
|---|---|---|
| 1 | Financial data loss, high impact and modest local cost | Hardened the restore drill with an empty-target guard, single transaction, SCRAM, loopback binding and consistent snapshot comparison. Rehearsed a populated isolated restore. Provider point-in-time recovery and object recovery remain release gates. |
| 2 | Unauthorized outbound data, high impact and low implementation cost | Restricted webhook destinations at registration and dispatch. Checked tenant binding, refused redirects and omitted encrypted signing material from the creation response. Require outbound network controls and approved hosts before enabling. |
| 3 | Duplicate or stalled delivery, high availability impact and low cost | Added bounded randomized retries, aligned job and delivery retry timestamps, deadlines and safe failure messages. Keep ambiguous interruptions in review. Post-commit notification and webhook dispatch can still fail independently. |
| 4 | Restart churn and silent failures, moderate cost | Separated process liveness from readiness, reused the database client, reduced worker responses to status fields and added JSON batch counts. Corrected standalone CI smoke expectations. Actual operator alert delivery and agreed service objectives are missing. |
| 5 | Slow or costly requests, measure before changing schema | Sampled authenticated reads and worker exports. Keep current indexes and pagination pending representative plans, saturation and memory evidence. Scheduler loops over active organizations and tasks with a 10,000 organization cap. No basis for a new distributed system. |

## Evidence key

All paths are relative to the repository root. Commands, test scope and caveats are in [production test results](PRODUCTION_TEST_RESULTS.md).

| Key | Locations and evidence |
|---|---|
| R | `src/server/rate-limit/rate-limiter.ts`, `src/proxy.ts`, `tests/support/redis-rate-limit.cjs` and the isolated worker run. Sensitive rules also appear in `src/server/auth/better-auth.ts`. |
| X | `src/proxy.ts` nonce, CSP and browser headers, `src/app/api/reports/exports/route.ts` private responses, `next.config.ts` and `nginx/staging.conf`. HTTP header spot check and prior FRONTEND_GAPS.md private retrieval. |
| D | `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `compose.local.yml`, `compose.staging.yml`, `nginx/nginx.conf`, `nginx/staging.conf`, `scripts/staging.sh` and `docs/DEPLOYMENT_GUIDE.md`. Static review only for containers and ingress. |
| C | `package.json`, `package-lock.json`, `.github/workflows/ci.yml`, `scripts/smoke-standalone.mjs`. Local production dependency audit, build and standalone smoke. Hosted job unverified. |
| W | `src/server/jobs/worker.service.ts` claimNextJob, recoverExpiredJobs and processNextJob, `job.service.ts` and `scheduler-runner.service.ts` in the same directory, `scripts/worker.mjs`, `src/server/audit/audit.service.ts` after commit. `tests/support/local-workflows.mjs`, `isolated-dependencies.mjs` and `tests/unit/engineering.test.ts`. |
| S | `src/app/api/notifications/stream/route.ts`, `src/app/api/dashboard/stream/route.ts` and `docs/REALTIME_VERIFICATION_REPORT.md`. Source review of SSE and scoped reads, no new sustained stream test. |
| A | `src/server/accounting/posting.ts`, `src/server/accounting/reports.ts`, `src/server/audit/audit.service.ts`, `src/app/api/reimbursements/[id]/route.ts`, `tests/support/accounting.cjs`, `docs/ACCOUNTING_ACCEPTANCE.md` and the populated recovery fixture. |
| B | `prisma/schema.prisma`, `prisma/migrations`, `src/server/db/client.ts`, `src/app/api/health/route.ts` and `scripts/backup-drill.mjs`. Counted index declarations, applied migrations to isolated clusters and checked recovered history. |
| F | `src/app/api/workspace-settings/route.ts`, `src/app/api/reports/exports/route.ts`, `src/server/reports/export-pipeline.service.ts`, `tests/support/frontend-closure.mjs` and `docs/FRONTEND_GAPS.md`. Current risks, latency and file cases plus earlier register and browser evidence. |
| H | `src/app/api/health/route.ts`, `src/app/api/health/live/route.ts`, `src/app/api/health/readiness/route.ts`, `src/server/jobs/worker-heartbeat-policy.ts`, `scripts/staging-health.mjs`, `docs/disaster-recovery.md`. Local startup, standalone smoke, heartbeat expiry and replacement. |
| O | `src/server/monitoring/monitoring.service.ts`, `src/server/logger/logger.ts`, `src/app/api/jobs/worker/route.ts`, `scripts/worker.mjs` and `docs/incident-response.md`. Checked response schema and process heartbeat. No collector or pager exercise. |
| K | `src/server/api/guard.ts`, `src/server/auth/better-auth.ts`, `src/server/permissions/rbac.ts`, `src/server/security/encryption.service.ts`, `scripts/deployment-preflight.mjs`, `docs/security.md` and `docs/FRONTEND_FUNCTIONAL.md`. Isolated role denial, MFA and session checks, local negative preflight. |
| Y | `src/app/api/webhooks/route.ts`, `src/server/webhooks/destination.ts`, `src/server/webhooks/webhook.service.ts`, `src/server/jobs/worker.service.ts` processWebhook, `tests/unit/engineering.test.ts` and `tests/unit/infrastructure.test.ts`. Unit scope only for destinations and signatures. |
| Z | `scripts/backup-drill.mjs`, `scripts/check-local-integrity.mjs`, `docs/disaster-recovery.md`. Temporary cluster restore tests and explicit empty-source limitation. |
| I | `docs/incident-response.md` and Incident model in `prisma/schema.prisma`. Earlier incident progression in `docs/FRONTEND_GAPS.md`. |

## All 109 decisions

| No. | Concept | Classification | Evidence | Scope and remaining uncertainty |
|---|---|---|---|---|
| 1 | Rate limiting | IMPLEMENTED AND VERIFIED | R | Redis limiter and expiry tested locally, edge IP trust needs hosting checks |
| 2 | Caching | PARTIALLY IMPLEMENTED | X | Static caching and private no-store responses, no shared application cache required |
| 3 | Load balancing | NOT REQUIRED FOR FLOW | D | Single web instance, no replica traffic target |
| 4 | Reverse proxies | IMPLEMENTED BUT NEEDS VERIFICATION | D | Staging nginx terminates TLS and disables buffering, no live ingress proof |
| 5 | API gateways | NOT REQUIRED FOR FLOW | D | One application API boundary suffices |
| 6 | CI/CD | PARTIALLY IMPLEMENTED | C | CI includes migrations, build and tests, no verified release automation |
| 7 | Docker | IMPLEMENTED BUT NEEDS VERIFICATION | D | Dockerfile and three Compose manifests, no local Docker CLI |
| 8 | Kubernetes | NOT REQUIRED FOR FLOW | D | Two application processes fit Compose |
| 9 | Service discovery | NOT REQUIRED FOR FLOW | D | Compose DNS already addresses services |
| 10 | Circuit breakers | NOT REQUIRED FOR FLOW | W | Bounded work and retries are preferable at this scale |
| 11 | Timeouts | PARTIALLY IMPLEMENTED | W | 15 s provider and 20 s storage PUT deadlines added, end-to-end batch deadline remains |
| 12 | Retries | IMPLEMENTED AND VERIFIED | W | Retry and terminal states covered in isolated workflow evidence |
| 13 | Exponential backoff | IMPLEMENTED AND VERIFIED | W | Unit range and cap plus actual delayed email retry with the same persisted due time |
| 14 | Idempotency | IMPLEMENTED AND VERIFIED | A | Concurrent replay and linked posting checks, excludes provider side effects |
| 15 | Message queues | IMPLEMENTED AND VERIFIED | W | PostgreSQL jobs processed by worker including export fixtures |
| 16 | Pub/sub | NOT REQUIRED FOR FLOW | S | Persisted notifications and streams suffice |
| 17 | Event-driven architecture | PARTIALLY IMPLEMENTED | W | Post-commit webhook enqueue has a failure window |
| 18 | Distributed transactions | NOT REQUIRED FOR FLOW | A | Single authoritative financial database |
| 19 | Saga pattern | NOT REQUIRED FOR FLOW | A | No distributed financial commit |
| 20 | Dead letter queues | PARTIALLY IMPLEMENTED | W | DEAD tested, outcome review and controlled replay still manual |
| 21 | Cron jobs | IMPLEMENTED AND VERIFIED | W | Scheduler windows and overlap tested locally |
| 22 | WebSockets | NOT REQUIRED FOR FLOW | S | One-way updates suffice |
| 23 | Long polling | NOT REQUIRED FOR FLOW | S | SSE and normal fetch cover clients |
| 24 | Server-Sent Events | IMPLEMENTED BUT NEEDS VERIFICATION | S | Authenticated stream handlers present, reconnect under proxy untested |
| 25 | Database indexing | IMPLEMENTED AND VERIFIED | B | 116 explicit index declarations and schema migrations, no planner guarantee |
| 26 | Query optimization | PARTIALLY IMPLEMENTED | F | Paging tested, registers still materialize full results |
| 27 | N+1 query prevention | PARTIALLY IMPLEMENTED | F | Batch queries exist, no query-count regression budget |
| 28 | Connection pooling | IMPLEMENTED BUT NEEDS VERIFICATION | B | Health now reuses Prisma, host connection budget and saturation untested |
| 29 | Read replicas | NOT REQUIRED FOR FLOW | B | No measured read saturation |
| 30 | Sharding | NOT REQUIRED FOR FLOW | B | Existing tenant scope fits a single database |
| 31 | Partitioning | NOT REQUIRED FOR FLOW | B | No demonstrated table maintenance constraint |
| 32 | Replication | BLOCKED BY EXTERNAL INFRASTRUCTURE | D | Provider durability and replication policy unverified |
| 33 | Leader election | NOT REQUIRED FOR FLOW | W | Unique scheduler windows eliminate leader requirement |
| 34 | CAP theorem implications | NOT REQUIRED FOR FLOW | A | Design tradeoff, financial writes require PostgreSQL availability |
| 35 | Eventual consistency | IMPLEMENTED AND VERIFIED | F | Queued exports become downloadable after processing, no delivery SLA |
| 36 | Optimistic locking | IMPLEMENTED AND VERIFIED | F | Settings stale-write and concurrent conflict checks |
| 37 | Pessimistic locking | IMPLEMENTED AND VERIFIED | A | Posting and audit row locks exercised under contention |
| 38 | Distributed locks | NOT REQUIRED FOR FLOW | A | Row locks and unique keys suffice for current topology |
| 39 | Race-condition prevention | IMPLEMENTED AND VERIFIED | A | Duplicate payment race produced one payment and ledger entry |
| 40 | Deadlock prevention | PARTIALLY IMPLEMENTED | A | Locking exists, no proof across all lock orders or retry paths |
| 41 | Memory leak prevention | PARTIALLY IMPLEMENTED | W | Timer cleanup present, long-running leak test absent |
| 42 | Garbage collection awareness | PARTIALLY IMPLEMENTED | F | Single post-GC register sample, no sustained heap profile |
| 43 | Thread safety | IMPLEMENTED AND VERIFIED | W | Conditional job claims and local overlap cases, no native threading required |
| 44 | Backpressure | PARTIALLY IMPLEMENTED | W | Bounded batches, no enforced backlog quota |
| 45 | Autoscaling | NOT REQUIRED FOR FLOW | D | No sustained saturation evidence |
| 46 | Horizontal scaling | IMPLEMENTED BUT NEEDS VERIFICATION | W | Worker overlap tested, multi-web coordination unverified |
| 47 | Vertical scaling | NOT REQUIRED FOR FLOW | D | Host sizing follows measured demand |
| 48 | CDN | NOT REQUIRED FOR FLOW | X | No global delivery requirement |
| 49 | Edge caching | NOT REQUIRED FOR FLOW | X | Avoid shared caching of private responses |
| 50 | Cache invalidation | PARTIALLY IMPLEMENTED | F | Refresh and polling tested, stale multi-client cases remain |
| 51 | Feature flags | NOT REQUIRED FOR FLOW | D | Environment switches suffice |
| 52 | Blue-green deployment | NOT REQUIRED FOR FLOW | D | Single release and rollback procedure sufficient |
| 53 | Canary deployment | NOT REQUIRED FOR FLOW | D | No multi-fleet rollout requirement |
| 54 | Rolling deployments | BLOCKED BY EXTERNAL INFRASTRUCTURE | D | Depends on deployment host and replica topology |
| 55 | Rollbacks | PARTIALLY IMPLEMENTED | H | Recovery guide exists, compatible image rollback unexercised |
| 56 | Health checks | IMPLEMENTED AND VERIFIED | H | Local HTTP dependency check, provider connectivity excluded |
| 57 | Liveness checks | IMPLEMENTED AND VERIFIED | H | Dedicated no-store liveness bypasses auth and database, local HTTP 200 |
| 58 | Readiness checks | IMPLEMENTED AND VERIFIED | H | Local database, heartbeat and rate backend checked, mail and storage configuration only |
| 59 | Monitoring | PARTIALLY IMPLEMENTED | O | Health and metric helpers, no managed monitoring |
| 60 | Structured logging | PARTIALLY IMPLEMENTED | O | JSON batch duration and counts added, no complete log collection or redaction proof |
| 61 | Distributed tracing | NOT REQUIRED FOR FLOW | O | Request correlation sufficient for this service |
| 62 | Metrics | PARTIALLY IMPLEMENTED | O | Batch metrics emitted, no sustained collector or backlog trend |
| 63 | Alerts | MISSING | O | No tested operator delivery |
| 64 | SLOs | MISSING | O | Service targets not approved |
| 65 | SLIs | PARTIALLY IMPLEMENTED | O | Readiness checks exist, no continuous measurements |
| 66 | Error budgets | NOT REQUIRED FOR FLOW | O | Establish service targets before release budgets |
| 67 | Observability | PARTIALLY IMPLEMENTED | O | Logs and probes, no tested alert pipeline |
| 68 | Secrets management | PARTIALLY IMPLEMENTED | K | Environment validation and key checks, custody and rotation external |
| 69 | IAM | PARTIALLY IMPLEMENTED | K | Role isolation tested, provider policies unverified |
| 70 | OAuth | NOT REQUIRED FOR FLOW | K | Better Auth email sessions meet current requirement |
| 71 | JWT rotation | NOT REQUIRED FOR FLOW | K | Database sessions, no platform JWT issuance requirement |
| 72 | TLS | BLOCKED BY EXTERNAL INFRASTRUCTURE | D | TLS configuration requires real certificate and ingress verification |
| 73 | Encryption at rest | PARTIALLY IMPLEMENTED | K | Integration secrets encrypted, storage and database policies unverified |
| 74 | Encryption in transit | PARTIALLY IMPLEMENTED | D | Staging TLS, upstream encryption and local network boundary need verification |
| 75 | WAF | NOT REQUIRED FOR FLOW | D | Optional managed edge protection based on exposure |
| 76 | DDoS protection | BLOCKED BY EXTERNAL INFRASTRUCTURE | D | Provider network protection and quotas unverified |
| 77 | SQL injection prevention | PARTIALLY IMPLEMENTED | B | Parameterized Prisma queries sampled, no exhaustive assurance |
| 78 | XSS prevention | PARTIALLY IMPLEMENTED | X | Nonce CSP and React rendering, no exhaustive assurance |
| 79 | SSRF prevention | PARTIALLY IMPLEMENTED | Y | Exact host and HTTPS checks at creation and delivery, redirects disabled, resolved-address controls external |
| 80 | Database migrations | IMPLEMENTED AND VERIFIED | B | Migration deploy on isolated databases, no production rehearsal |
| 81 | Schema versioning | IMPLEMENTED AND VERIFIED | B | Ordered migration history and status, legacy migrations retained |
| 82 | Disaster recovery | PARTIALLY IMPLEMENTED | Z | Populated recovery exercise passed, object versions and provider RTO untested |
| 83 | Backups | PARTIALLY IMPLEMENTED | Z | Snapshot counts and row checksums on eleven tables passed, off-site schedule unverified |
| 84 | Failover | BLOCKED BY EXTERNAL INFRASTRUCTURE | Z | Managed database recovery or failover exercise required |
| 85 | Multi-region deployment | NOT REQUIRED FOR FLOW | Z | One college deployment region adequate |
| 86 | Chaos engineering | NOT REQUIRED FOR FLOW | W | Targeted interruption testing sufficient |
| 87 | Cost optimization | NOT REQUIRED FOR FLOW | D | No provider costs or utilization baseline |
| 88 | Cold starts | NOT REQUIRED FOR FLOW | D | Persistent Next server and worker |
| 89 | Serverless limits | NOT REQUIRED FOR FLOW | D | No serverless deployment |
| 90 | Latency | IMPLEMENTED AND VERIFIED | F | Local authenticated profile request timing measured, no production inference |
| 91 | Throughput | PARTIALLY IMPLEMENTED | F | Four concurrent clients sampled locally, no sustained throughput measurement |
| 92 | P99 latency | IMPLEMENTED AND VERIFIED | F | Reproducible local 100-request nearest-rank P99 measured, no production baseline |
| 93 | Tail latency | PARTIALLY IMPLEMENTED | F | Local tail observed, continuous monitoring absent |
| 94 | Network partitions | PARTIALLY IMPLEMENTED | H | Dependency failures and heartbeat expiry covered partly, no network isolation drill |
| 95 | Clock skew | PARTIALLY IMPLEMENTED | Y | Signed timestamps, host synchronization unverified |
| 96 | DNS | BLOCKED BY EXTERNAL INFRASTRUCTURE | D | Domain and DNS records require ownership |
| 97 | TCP vs UDP | NOT REQUIRED FOR FLOW | D | Existing HTTP and PostgreSQL transports suffice |
| 98 | HTTP/2 | NOT REQUIRED FOR FLOW | D | HTTP/1.1 supports current streaming needs |
| 99 | HTTP/3 | NOT REQUIRED FOR FLOW | D | No demonstrated latency requirement |
| 100 | gRPC | NOT REQUIRED FOR FLOW | D | Existing HTTP handlers suffice |
| 101 | Webhooks | PARTIALLY IMPLEMENTED | Y | HMAC and delivery queue present, no live receiver acceptance |
| 102 | API versioning | NOT REQUIRED FOR FLOW | Y | Internal UI and API deployed together, review before public clients |
| 103 | Semantic versioning | PARTIALLY IMPLEMENTED | C | Package version present, no enforced release tagging |
| 104 | Infrastructure as Code | PARTIALLY IMPLEMENTED | D | Compose describes services, managed environment provisioning external |
| 105 | Terraform | NOT REQUIRED FOR FLOW | D | No multi-environment provisioning requirement beyond manifests |
| 106 | Helm | NOT REQUIRED FOR FLOW | D | No Kubernetes |
| 107 | Build caching | PARTIALLY IMPLEMENTED | C | setup-node caches npm downloads only, no verified Next build cache |
| 108 | Dependency management | PARTIALLY IMPLEMENTED | C | Lockfile and audit gate present, provider CI and patch review pending |
| 109 | Incident management and postmortems | PARTIALLY IMPLEMENTED | I | Runbook exists, no recorded response exercise or postmortem |

See [production readiness](PRODUCTION_READINESS.md) for operational requirements. Older QA, authentication and dependency reports describe different points in time. Recent isolated results take precedence for the matching behavior only. Prior frontend counts were excluded from this run.
