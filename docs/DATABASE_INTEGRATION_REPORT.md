# FLOW database integration report

**Status:** PASS for local PostgreSQL connectivity, migration state, and rollback-only integration checks. Live authenticated workflows remain unverified.

The local `flow_treasury_dev` database is reachable with the configured application role and reports eleven migrations current. Better Auth account/session/verification/two-factor tables are additive. Legacy identity columns and historical migration names are retained for safe compatibility; no records were deleted.

`npm test` passes **60/60**. The suite includes rollback-only application writes, tenant-scoped ledger/idempotency checks, authorization boundaries, Better Auth configuration/session policy, authentication email-template semantics, production-secret readiness, and worker/rate-limit boundaries. No committed integration fixture rows remain from the rollback checks.

Authenticated role workflows, email/MFA delivery, multi-session isolation, Redis-backed worker execution, and staging database verification remain blocked until approved external services and identities are provisioned. Do not run `prisma migrate reset`.
