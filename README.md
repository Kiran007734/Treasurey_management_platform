# FLOW

FLOW is the financial operating system for student clubs: a secure, multi-tenant treasury workspace for verified organizations.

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
```

Copy `.env.example` to `.env`, then configure PostgreSQL before running database commands.

For local UI work without Clerk credentials, set `FLOW_DEV_AUTH=true` only with `NODE_ENV=development` and run the seed first. This mode is rejected outside development; production requires Clerk configuration.

The application uses Clerk for identity, Prisma/PostgreSQL for persistence, and a server-only `TenantContext` for every organization-owned read or mutation. Financial corrections are reversals; posted ledger rows are never updated or deleted.

Operational guides are in [infrastructure hardening](docs/infrastructure-hardening.md), [security architecture](docs/security.md), [AI intelligence](docs/ai-intelligence.md), [incident response](docs/incident-response.md), [disaster recovery](docs/disaster-recovery.md), and the [production checklist](docs/production-checklist.md).
