# FLOW

FLOW helps college clubs track funds, member contributions, sponsorships, event spending and reimbursements. Members manage their own claims and files. Club officers review budgets, approve expenses and share reports.

## Club finance priorities

- Start with available cash and bank balances, approved income and expenses, pending requests and budget use. Available funds show cash on hand before setting aside outstanding claims or planned expenses.
- Link a transaction to its event for event totals. Link an expense to its budget and category for budget usage. A sponsor commitment becomes income only when an approved receipt is recorded.
- Use Reports for club summaries. Treasurers can open Account checks for detailed accounting, trial balance and integrity checks. Keep the double-entry records and audit trail behind these views. Use repayment only to correct an actual paid claim after funds are returned.
- Use [Club operations](docs/CLUB_OPERATIONS.md) for claim receipts, transaction invoices, event expenses, individual dues and budget categories.
- Automated bank connections, advanced reconciliation, multi-bank operations, enterprise forecasting, financial instruments and more specialized reversal or settlement flows are outside the current scope. A banking integration is not a release prerequisite.

## Foundation

- Next.js App Router with route groups for auth, onboarding, organization workspace, admin, and public content
- Deep navy / emerald design system with responsive dashboard shell and accessible states
- Prisma/PostgreSQL data model for organizations, RBAC, treasury, immutable ledger, budgets, events, reimbursements, sponsorships, documents, reports, audit, security, notifications, and analytics
- Tenant-aware server helpers and a centralized error, logging, validation, and permission boundary

## Local commands

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm run db:validate
npm run db:generate
npm run db:migrate:deploy
npm run backup:preflight
npm run backup:drill
```

Set `FLOW_BACKUP_NONPROD=true` only for an explicitly approved non-production backup drill. Add `FLOW_BACKUP_TEMP_CLUSTER=true` to run the disposable local restore check; see the [disaster recovery guide](docs/disaster-recovery.md).

For staging or production, load the private deployment environment and run `FLOW_DEPLOYMENT_PREFLIGHT=true npm run deployment:preflight` before starting services.

Copy `.env.example` to `.env`, then configure PostgreSQL before running database commands.

For local UI work, configure `BETTER_AUTH_SECRET` (at least 32 random bytes for shared environments) and use a verified non-production Better Auth identity. Keep `FLOW_DEV_AUTH=false`; no development identity bypass is required. To write demo records, explicitly set `FLOW_ALLOW_DEMO_SEED=true` only for a controlled local `npm run db:seed` run. The seed refuses production environments and does not fake MFA enrollment. Production requires a persistent Better Auth secret, verified identities, and MFA for privileged roles.

The application uses Better Auth for registration, verified email, password reset, sessions, sign-out, and MFA, with Prisma/PostgreSQL for persistence and a server-only `TenantContext` for every organization-owned read or mutation. Nullable legacy identity columns and migration names remain only for safe historical-data compatibility; they are not used for authorization. Financial corrections are reversals; posted ledger rows are never updated or deleted.

Operational guides are in [infrastructure hardening](docs/infrastructure-hardening.md), [security architecture](docs/security.md), [AI intelligence](docs/ai-intelligence.md), [incident response](docs/incident-response.md), [disaster recovery](docs/disaster-recovery.md), and the [production checklist](docs/production-checklist.md).
