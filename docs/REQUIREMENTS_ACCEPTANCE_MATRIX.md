# FLOW requirements acceptance matrix

Local verification was updated on 11 December. Live provider and staging acceptance remain open. [External dependency verification](EXTERNAL_DEPENDENCY_VERIFICATION.md)

| Requirement | Current evidence | Status |
|---|---|---|
| Public landing/legal/onboarding routes | Production build and anonymous smoke | PASS |
| Better Auth registration, verified email, password reset, login/logout, sessions, MFA | Runtime routes/UI, server provider, configuration tests, unauthenticated route probe | CODE PASS; live delivery BLOCKED |
| Server-side RBAC and tenant isolation | Seven authenticated local portal selections, protected reads, foreign-account denial, and Member denial for Platform Admin | PARTIAL. Staging journeys remain open. |
| Financial workflows and audit/idempotency controls | Domain, rollback-only integration, and service tests | PASS at code/test level |
| Redis rate limiting and worker execution | Concurrent worker/scheduler HTTP requests, PostgreSQL effects, retry success and terminal failure | PASS for tested database-backed jobs. Live Redis heartbeat BLOCKED. |
| Staging/production readiness | Deployment preflight and Compose configuration | BLOCKED — no approved staging target or credentials |
| Backup and restoration | Disposable local recovery-cluster drill | PASS locally; managed staging/production restore remains unverified |

## Regression evidence

- `npm test` passed all 61 tests. No skips.
- Built-app Chromium passed all 11 tests, including narrow-viewport, recovery, and anonymous access checks.
- `npm run typecheck`, `npm run lint`, `npm run build`, `npm run verify`, `npm run db:validate`, and `npm run db:generate`: PASS.
- `npm audit --json` and production audit: zero vulnerabilities.
- Standalone smoke: health 200, readiness 503, unauthenticated protected page redirect, protected API 401.

## Remaining actions

Configure a persistent `BETTER_AUTH_SECRET`, email provider/mailbox, Redis, worker secret, approved seven-role identities, and staging. Exercise authenticated browser/API workflows, MFA, session revocation, tenant isolation, real-time delivery, and job execution. No secrets or live identity data were recorded.
