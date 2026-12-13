# FLOW authentication verification

## Windows local acceptance, 12 December 2026

The local application uses Better Auth and PostgreSQL. The sign-up route creates a pending challenge. Personal email verification advances that challenge to central approval. Only successful central approval creates a verified user, credential and Member membership. Concurrent submissions serialize on a PostgreSQL row lock. Delivery uses the configured private approver and server-selected registration workspace.

Sign in at `/sign-in`. Ordinary verified accounts use their password. Existing enrolled accounts retain Better Auth MFA. Platform Admin, President, Treasurer and Faculty Coordinator retain privileged MFA requirements. The server resolves a platform grant to `/admin/analytics` and a single active tenant membership to its role-specific `/dashboard`. Multiple eligible memberships use the workspace chooser.

## Evidence

| Check | Observed result |
|---|---|
| Unit suite | 62 passed, 0 failed, 0 skipped |
| Playwright smoke and recovery | 11 passed against the built app in Chromium |
| Windows localhost test accounts | All seven authenticated and reached their dashboards. The role-selection API denied the six other roles for each account. |
| Automatic routing | Chromium started at the continuation route with authenticated sessions and no selected portal. All seven roles reached the expected dashboard. |
| Registration | Chromium submitted the form and entered codes from two separate recipients captured by a loopback SMTP server. No user existed after the first code. Final approval created exactly one Member in the configured workspace. |
| Negative registration cases | Both expiry windows, incorrect codes, wrong stage, immediate resend, exhausted attempts, replay, duplicate registration, public role input and the disabled native signup endpoint were exercised. Simultaneous first-time approval produced one successful response and one rejection. |
| Ordinary sign-in | Chromium cleared cookies and signed in again using only email and password. Remember me produced a persistent session cookie. |
| Recovery and compatibility | Existing credential fixtures verified their email and signed in. The worker delivered a password-reset link to the local SMTP inbox. Chromium used it to set a password. The old password failed and the new password worked. Reset-token reuse, session revocation and logout were also tested. |
| Finance | Isolated PostgreSQL checks covered concurrent approvals, rejection, ledger postings, audit, tenant denial, reimbursements, budgets, event finance, sponsorship, document registration and reports. |
| Privileged assignment | A club applicant received a Member membership. A Member could not verify the organization. Authenticated platform review granted the founder Club Admin. |
| Build and schema | Typecheck, ESLint, Prisma validation and Next.js production build passed. The Windows development database reported all 12 migrations applied. |

## Implementation

- `src/server/auth/registration.ts`, `better-auth.ts` and the email transport implement the signup endpoint and SMTP/Resend delivery. Password resets and legacy verification links still use Better Auth.
- `StudentAuth.tsx`, `StudentAuth.module.css`, `ResetPasswordForm.tsx`, the auth route pages, continuation page, factor challenge and proxy implement the new entry points. Legacy login and signup URLs remain usable. The old AuthPage, RoleLogin, VerifyEmailForm and role picker were removed.
- The organization registration and platform review routes defer a new founder's Club Admin assignment until platform approval.
- `prisma/schema.prisma` and migration `20261212010000_pending_registrations` add the pending challenge table and expiry index. Existing account, session, role, grant, financial and ledger tables needed no data migration.
- `.env.example`, Docker Compose and deployment preflight document or pass the two private registration settings. Windows setup and test commands are in [Local Windows](LOCAL_WINDOWS.md).
- `tests/support/registration-workflows.mjs` exercises the actual built application, PostgreSQL, SMTP and Chromium. Legacy identity fixtures and role tests exercise account compatibility, administrative approval and protected workflows.

The Windows inbox at [localhost:8025](http://localhost:8025) captures both messages for development. External delivery requires a verified Resend sender domain, `RESEND_FROM_EMAIL`, `RESEND_API_KEY` and receipt checks in separate student and approver inboxes. Production preflight rejects the local environment. Staging and production deployment remain outside this verification.
