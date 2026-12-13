# FLOW repository identity report

**Verification date:** 6 December 2026 (Asia/Kolkata)  
**Result:** Confirmed — this is the previously verified FLOW repository.

The application repository is:

`<project-parent>\Treasurey_management_platform-main (1)\Treasurey_management_platform-main`

`package.json` names the npm package `treasurey_management`; the README and application identify the product as FLOW, the financial operating system for student clubs.

## Current configuration

- PostgreSQL datasource with `DATABASE_URL`/`DIRECT_URL`.
- Local database target: `flow_treasury_dev` on PostgreSQL 18, using the application role `flow_treasury_app`.
- Better Auth is the sole runtime identity provider. Clerk packages, runtime routes, middleware, and probe are removed.
- Nullable legacy identity columns and historical migration names are preserved for safe migration/audit compatibility; no identity records or migrations were deleted.
- `.env` was inspected by key names only; credential values were never displayed, copied, or committed.

## Migration evidence

Eleven migration directories are present and `npx prisma migrate status` reports the database schema is up to date. The history includes Better Auth tables, provider-webhook/idempotency history, legacy identity bridge fields, ledger idempotency, and transaction-approval idempotency. Historical names are retained as migration history, not active provider dependencies.

## Verification evidence

- 58 unit/integration tests pass.
- 8 anonymous/protected-boundary and narrow-viewport Playwright tests pass.
- Typecheck, lint, Prisma validation/generation, production build, `npm run verify`, and standalone smoke pass.
- Full dependency audit reports zero vulnerabilities.
- Disposable backup/restore drill passed with 11 migrations and 68 public tables restored; source database was unchanged.

Live email/MFA delivery, seven approved role identities, Redis/worker execution, staging, and public deployment remain unverified because the required external services and accounts are not available in this environment.
