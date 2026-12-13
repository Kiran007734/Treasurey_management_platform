# FLOW Treasury security controls (current)

- Better Auth provides the authentication/session boundary: scrypt password hashing, database-backed opaque sessions, secure cookies in production, verified-email enforcement, password-reset session revocation, sign-out, and TOTP/backup-code support.
- Better Auth origin and CSRF checks remain enabled. Authentication routes are rate-limited, with tighter rules for sign-in, sign-up, and reset requests.
- `src/proxy.ts` adds security headers and protects non-public pages. API guards resolve sessions server-side; browser-provided role, organization, owner, and amount fields are not authorization facts.
- PostgreSQL `Membership` and `PlatformAdminGrant` remain the authorization source. Tenant queries and financial mutations retain existing scope, idempotency, audit, reversal, and transaction boundaries.
- `/api/security/sessions` lists only active Better Auth sessions owned by the current user. Targets are checked for ownership and expiry before revocation; the current session cannot be revoked from the screen.
- `BETTER_AUTH_SECRET` must be a unique random value of at least 32 bytes in every deployed environment; its local development fallback is ephemeral and is not acceptable for production.
- `/api/health/readiness` fails closed unless all production signing/encryption/worker secrets meet the minimum length policy, in addition to database, storage, email, queue, worker, auth, and rate-limit checks.
- Secrets are never committed, rendered in reports, or returned by health endpoints. `.env*` is ignored by the repository rule. Existing `.env` values must be removed or rotated manually if obsolete.
- Live email, MFA challenge, external storage, worker, backup, and browser role journeys are not claimed as verified until exercised against configured non-production services.
