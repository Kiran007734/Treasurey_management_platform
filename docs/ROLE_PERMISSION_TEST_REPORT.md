# FLOW role and permission verification

**Code status:** PASS — Better Auth sessions resolve server-side to FLOW users, active memberships, role permissions, tenant scope, and platform grants.  
**Local authenticated API status:** Seven distinct synthetic Better Auth identities selected their assigned portal and read protected data in a disposable PostgreSQL cluster. MFA-required roles completed enrollment and challenge. The table below tracks staging identities. [Local test evidence](EXTERNAL_DEPENDENCY_VERIFICATION.md)

| Role | Source-level authorization | Live journey |
|---|---|---|
| Platform Admin | PASS — separate `PlatformAdminGrant` boundary | BLOCKED — no approved identity |
| Club Admin | PASS — RBAC and tenant scope | BLOCKED — no approved identity |
| Treasurer | PASS — financial workflow permissions | BLOCKED — no approved identity |
| President | PASS — approval and oversight permissions | BLOCKED — no approved identity |
| Secretary | PASS — operational permissions | BLOCKED — no approved identity |
| Faculty Coordinator | PASS — scoped oversight permissions | BLOCKED — no approved identity |
| Member | PASS — owner and tenant restrictions | BLOCKED — no approved identity |

`npm test` passes **60/60** with no skipped or blocked tests. The suite covers RBAC boundaries, cross-tenant rejection, owner checks, approval rules, invitation matching, CSRF/origin policy, Better Auth configuration, authentication email-template semantics, production-secret readiness, rollback-only PostgreSQL checks, and worker/rate-limit boundaries. It does not claim live authenticated role journeys.

Before staging approval, provision approved non-production Better Auth identities and matching memberships/grants privately, then exercise login, logout, direct protected routes/APIs, workspace switching, MFA-required actions, tenant isolation, and the financial workflows for all seven roles.
