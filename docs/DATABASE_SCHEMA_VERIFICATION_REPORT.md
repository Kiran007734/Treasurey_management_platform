# Database Schema Verification Report

> Historical database verification record. The migration/schema observations below remain useful, but provider-specific references and test counts describe the earlier Clerk-era audit. For the current Better Auth-only status and current verification counts, see [QA_REPORT.md](QA_REPORT.md), [AUTHENTICATION_VERIFICATION_REPORT.md](AUTHENTICATION_VERIFICATION_REPORT.md), and [REQUIREMENTS_ACCEPTANCE_MATRIX.md](REQUIREMENTS_ACCEPTANCE_MATRIX.md).

**Report date:** 30 November 2026  
**Result:** PASS — the live public schema matches the Prisma datamodel for Prisma-supported objects.

## Work completed

After deployment, Prisma compared the live datasource loaded through prisma.config.ts with prisma/schema.prisma. The command exited 0 and reported “No difference detected.” Prisma migrate status also reported that the database schema is up to date.

Catalog inspection counted 62 application tables (plus _prisma_migrations) and 41 PostgreSQL enum types with 240 labels. The reimbursement approvals table and its tenant, approver, and sequential-level constraints are present. Every application table was counted after the rollback smoke test: all 62 were empty. The only rows were in Prisma migration metadata.

The expected tables, enum types, keys, relations, and indexes were compared through Prisma’s live schema diff. The transaction integrity migration’s reference and idempotency uniqueness indexes are present as part of the matching schema.

## Commands and observed results

| Command or check | Result |
|---|---|
| npx prisma migrate status | PASS — database schema is up to date |
| npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code | PASS — no difference detected, exit code 0 |
| npm run db:validate | PASS — Prisma schema valid |
| npm run db:generate | PASS — Prisma Client v6.19.3 |
| Database catalog inspection | PASS — counts above; 0 application rows |
| npm run typecheck / npm run lint | PASS |
| npm test | PASS — 65 passed, 0 failed, 0 skipped, 0 todo |
| npm run build | PASS — exit code 0 |

A separate application-layer database smoke test also passed SELECT, transactional insert/read, rollback, and no-row-left checks.

A preliminary read-only enum probe used an unsupported enum_range(regtype) signature and returned PostgreSQL 42883. It made no changes. The corrected pg_type/pg_enum query returned 41 enum types and 240 labels.

## Migration and database status

Eleven migrations are currently applied. The original failed init attempt remains recorded as rolled back with zero applied steps; successful rows include the original three migrations, AI confidence, reimbursement approvals, Better Auth schema, Better Auth credential bridging, provider webhook events, Clerk organization mapping, ledger-entry idempotency, and transaction-approval idempotency. Connection was to local PostgreSQL 18.7, database flow_treasury_dev, role flow_treasury_app.

## Files changed

- Modified: prisma/migrations/00000000000000_init/migration.sql (BOM only).
- Added: prisma/migrations/20261130120000_optional_ai_insight_confidence/migration.sql (nullable confidence; preserves existing rows).
- Added: prisma/migrations/20261130133000_reimbursement_approvals/migration.sql (tenant-scoped sequential approval records).
- Added: prisma/migrations/20261204050000_ledger_entry_idempotency/migration.sql (database-enforced transaction-to-ledger uniqueness).
- Added: prisma/migrations/20261204060000_transaction_approval_idempotency/migration.sql (database-enforced transaction approval-level uniqueness).
- Created: this report.
- See docs/FINAL_IMPLEMENTATION_REPORT.md for the full direct file list.

## Test results, blockers, and next actions

Automated unit/service and rollback-only database integration tests passed 65/65, including two PostgreSQL rollback-only checks, four Clerk webhook boundary/retry checks, one Clerk-session normalization check, ExcelJS UUID and archive-chain compatibility checks, one Redis rate-limit fail-closed check, and one worker-heartbeat freshness check; the anonymous Playwright browser suite passed six checks. A broader database workflow and authenticated browser E2E suite are not configured. The schema diff and smoke checks do not prove application authorization, tenant isolation under real users, financial workflow behavior, concurrent idempotency, or UI behavior. Exercise live Clerk webhook delivery and approved test identities, then run those workflows before staging review.

