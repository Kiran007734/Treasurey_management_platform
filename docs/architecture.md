# FLOW architecture

FLOW is a multi-tenant Next.js application with four boundaries:

1. App Router pages and shared UI compose the workspace experience.
2. API handlers authenticate, validate, authorize, and create a `TenantContext`.
3. Domain services own workflow rules; repositories receive only scoped queries.
4. Prisma/PostgreSQL persists tenant-owned records, append-only ledger entries, and historical audit data.

The repository intentionally separates `features/` from `server/`: features describe domain behavior and UI, while server modules own trust boundaries, storage, and persistence.
