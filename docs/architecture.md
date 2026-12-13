# FLOW Treasury architecture (current)

FLOW is a Next.js 16 App Router application using PostgreSQL through Prisma 6. Better Auth 1.7.29 is the sole runtime authentication boundary. The browser can select a workspace, but the server resolves the authenticated session into a FLOW `User`, verifies active `Membership`, checks role permissions, and uses `PlatformAdminGrant` separately for platform administration.

Authentication routes are mounted at `/api/auth/[...all]`. The existing `User` model is reused for Better Auth's user table; `avatarUrl` is mapped to Better Auth's `image` field. Additive models `AuthAccount`, `AuthSession`, `AuthVerification`, and `AuthTwoFactor` map to `auth_accounts`, `auth_sessions`, `auth_verifications`, and `auth_two_factor`. Nullable legacy identity columns and historical migration names are retained for safe data compatibility only and are not used to authorize sessions.

Authorization remains in FLOW services and guards. No Better Auth organization, role, or client claim replaces the PostgreSQL membership model. Financial records, ledger entries, audit history, documents, notifications, jobs, and tenant filters are unchanged.

The request path is: Better Auth session → FLOW `User` → selected active `Membership` → server-side RBAC/tenant context → domain service → Prisma transaction/audit path. Session listing and revocation are database-backed and ownership-scoped. `PlatformAdminGrant` is required for `/admin/*` and platform APIs.
