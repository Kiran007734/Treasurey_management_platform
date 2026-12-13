# FLOW routes and permissions

Run node --import tsx scripts/route-inventory.ts to refresh this source inventory. See frontend acceptance for runtime checks.

PA = PLATFORM ADMIN, CA = CLUB ADMIN, T = TREASURER, P = PRESIDENT, S = SECRETARY, F = FACULTY COORDINATOR, M = MEMBER

Club scope requires active server-selected membership. Own records are limited to the signed-in member. Platform requires a grant and MFA. A session may have no active club. Alternatives use / and additional requirements use +. These are entry guards. Ownership, record state, approval level, action-specific permissions, step-up, CSRF and MFA can narrow access further.

## Navigation

- PLATFORM_ADMIN - Overview (/admin/analytics), Organizations (/admin/organizations), Verification (/admin/verification), Users (/admin/users), Integrity checks (/admin/integrity), Security (/admin/security). Login via /login/platform-admin to /admin/analytics
- CLUB_ADMIN - Overview (/dashboard), Contributions (/dashboard/dues), Budgets (/dashboard/budgets), Events (/dashboard/events), Transactions (/dashboard/transactions), Approvals (/dashboard/approvals), Members (/dashboard/members), Sponsorships (/dashboard/sponsorships), Documents (/dashboard/documents), Reports (/dashboard/reports), Audit log (/dashboard/audit), Settings (/dashboard/settings), Security (/dashboard/security). Login via /login/club-admin to /dashboard
- TREASURER - Overview (/dashboard), Contributions (/dashboard/dues), Transactions (/dashboard/transactions), Approvals (/dashboard/approvals), Budgets (/dashboard/budgets), Reimbursements (/dashboard/reimbursements), Events (/dashboard/events), Sponsorships (/dashboard/sponsorships), Documents (/dashboard/documents), Reports (/dashboard/reports), Accounting (/dashboard/accounting), Audit log (/dashboard/audit), Security (/dashboard/security). Login via /login/treasurer to /dashboard
- PRESIDENT - Overview (/dashboard), Contributions (/dashboard/dues), Approvals (/dashboard/approvals), Budgets (/dashboard/budgets), Reimbursements (/dashboard/reimbursements), Members (/dashboard/members), Transactions (/dashboard/transactions), Events (/dashboard/events), Sponsorships (/dashboard/sponsorships), Documents (/dashboard/documents), Reports (/dashboard/reports), Audit log (/dashboard/audit). Login via /login/president to /dashboard
- SECRETARY - Overview (/dashboard), Events (/dashboard/events), Members (/dashboard/members), Documents (/dashboard/documents), Reports (/dashboard/reports). Login via /login/secretary to /dashboard
- FACULTY_COORDINATOR - Overview (/dashboard), Financial overview (/dashboard/transactions), Reimbursements (/dashboard/reimbursements), Contributions (/dashboard/dues), Approvals (/dashboard/approvals), Budgets (/dashboard/budgets), Events (/dashboard/events), Documents (/dashboard/documents), Reports (/dashboard/reports), Audit log (/dashboard/audit). Login via /login/faculty-coordinator to /dashboard
- MEMBER - Overview (/dashboard), My contributions (/dashboard/dues), My reimbursements (/dashboard/reimbursements), Events (/dashboard/events), My documents (/dashboard/documents), Profile (/dashboard/profile). Login via /login/member to /dashboard

Profile and club notifications use the shared shell. Ledger, journals and accounts use Accounting. Platform health appears in Overview.

## Pages and handlers

| Route | Method | Role | Permission or condition | Scope | Redirect or denial |
|---|---|---|---|---|---|
|  `/forgot-password` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/verify-email` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/admin/analytics` | page | PA | Grant + MFA | Platform | Sign in, MFA or unavailable |
|  `/admin/integrity` | page | PA | Grant + MFA | Platform | Sign in, MFA or unavailable |
|  `/admin/organizations` | page | PA | Grant + MFA | Platform | Sign in, MFA or unavailable |
|  `/admin/security` | page | PA | Grant + MFA | Platform | Sign in, MFA or unavailable |
|  `/admin/users` | page | PA | Grant + MFA | Platform | Sign in, MFA or unavailable |
|  `/admin/verification` | page | PA | Grant + MFA | Platform | Sign in, MFA or unavailable |
|  `/api/accounting/returns` | POST | T, P | transactions:reverse + step-up | Club | 401/403 or scoped absence |
|  `/api/accounting` | GET | CA, T, P, S, F | reports:view + transactions:view | Club | 401/403 or scoped absence |
|  `/api/accounting` | POST | T | transactions:reconcile | Club | 401/403 or scoped absence |
|  `/api/accounts` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/accounts` | POST | T | transactions:create | Club | 401/403 or scoped absence |
|  `/api/activity` | GET | CA, T, P, F | audit:view | Club | 401/403 or scoped absence |
|  `/api/ai/anomalies` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/categorize` | POST | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/ai/executive-summary` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/features` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/forecast` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/fraud` | GET | CA, T, P, F | audit:view | Club | 401/403 or scoped absence |
|  `/api/ai/insights` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/insights` | POST | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/insights` | PATCH | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/institution` | GET | PA | platform:analytics:read | Platform | 401/403 |
|  `/api/ai/model-health` | GET | CA, T, P, F | audit:view | Club | 401/403 or scoped absence |
|  `/api/ai/query` | POST | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/recommendations` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/ai/reconciliation` | POST | T | transactions:reconcile | Club | 401/403 or scoped absence |
|  `/api/ai/search` | POST | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/approvals` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/approvals` | POST | T, P, F | transactions:approve | Club | 401/403 or scoped absence |
|  `/api/auth/[...all]` | GET | Varies | Better Auth and registration endpoints | Personal | Endpoint validation |
|  `/api/auth/[...all]` | POST | Varies | Better Auth and registration endpoints | Personal | Endpoint validation |
|  `/api/auth/csrf` | GET | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/auth/portal` | POST | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/auth/session` | GET | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/auth/session` | DELETE | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/budgets/[id]` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/budgets/[id]` | PATCH | CA, T, P, F | budgets:update / budgets:approve | Club | 401/403 or scoped absence |
|  `/api/budgets` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/budgets` | POST | CA, T | budgets:create | Club | 401/403 or scoped absence |
|  `/api/dashboard` | GET | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/dashboard/stream` | GET | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/documents/[id]/download` | GET | CA, T, P, S, F, M | documents:download | Club | 401/403 or scoped absence |
|  `/api/documents/[id]` | GET | CA, T, P, S, F, M | documents:view / documents:view:own | Club | 401/403 or scoped absence |
|  `/api/documents/[id]` | PATCH | CA, T, P, S, F | documents:view | Club | 401/403 or scoped absence |
|  `/api/documents/[id]` | DELETE | CA, T, P | documents:delete | Club | 401/403 or scoped absence |
|  `/api/documents/[id]/upload` | POST | CA, T, P, S, M | documents:upload | Club | 401/403 or scoped absence |
|  `/api/documents/[id]/upload` | PATCH | CA, T, P, S, M | documents:upload | Club | 401/403 or scoped absence |
|  `/api/documents/folders` | GET | CA, T, P, S, F | documents:view | Club | 401/403 or scoped absence |
|  `/api/documents/folders` | POST | CA, T, P, S, M | documents:upload | Club | 401/403 or scoped absence |
|  `/api/documents` | GET | CA, T, P, S, F, M | documents:view / documents:view:own | Club | 401/403 or scoped absence |
|  `/api/documents` | POST | CA, T, P, S, M | documents:upload | Club | 401/403 or scoped absence |
|  `/api/dues` | GET | CA, T, P, F, M | transactions:view / transactions:view:own except S | Club | 401/403 or scoped absence |
|  `/api/dues` | POST | T | transactions:create | Club | 401/403 or scoped absence |
|  `/api/events/[id]/finance` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/events/[id]/finance` | PATCH | CA, T, P, S | events:manage | Club | 401/403 or scoped absence |
|  `/api/events/[id]` | GET | CA, T, P, S, F, M | events:view | Club | 401/403 or scoped absence |
|  `/api/events/[id]` | PATCH | CA, T, P, S, F | events:manage / transactions:approve | Club | 401/403 or scoped absence |
|  `/api/events` | GET | CA, T, P, S, F, M | events:view | Club | 401/403 or scoped absence |
|  `/api/events` | POST | CA, T, P, S | events:manage | Club | 401/403 or scoped absence |
|  `/api/evidence/[id]` | GET | CA, T, P, S, F, M | documents:download | Club | 401/403 or scoped absence |
|  `/api/evidence` | POST | T, M | documents:upload + reimbursements:create / transactions:create | Club | 401/403 or scoped absence |
|  `/api/evidence` | GET | CA, T, P, S, F, M | documents:download | Club | 401/403 or scoped absence |
|  `/api/evidence` | PATCH | T | transactions:create | Club | 401/403 or scoped absence |
|  `/api/health/live` | GET | Any | Public status | Public | Service status |
|  `/api/health/readiness` | GET | Any | Public status | Public | Service status |
|  `/api/health` | GET | Any | Public status | Public | Service status |
|  `/api/integrations` | GET | CA | settings:update | Club | 401/403 or scoped absence |
|  `/api/integrations` | POST | CA | settings:update + step-up | Club | 401/403 or scoped absence |
|  `/api/jobs/[id]` | GET | CA, T, P, F | audit:view | Club | 401/403 or scoped absence |
|  `/api/jobs/[id]` | PATCH | CA, T, P, F | audit:view | Club | 401/403 or scoped absence |
|  `/api/jobs/heartbeat` | POST | Service | Worker authorization | Service | 401 |
|  `/api/jobs/operations` | GET | Monitor | Monitor authorization | Aggregate only | 401 |
|  `/api/jobs` | GET | CA, T, P, F | audit:view | Club | 401/403 or scoped absence |
|  `/api/jobs` | POST | CA, T, P, F | audit:view | Club | 401/403 or scoped absence |
|  `/api/jobs/scheduler` | POST | Service | Worker authorization | Service | 401 |
|  `/api/jobs/worker` | POST | Service | Worker authorization | Service | 401 |
|  `/api/members/invitations/accept` | POST | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/members` | GET | CA, T, P, S, F, M | transactions:view / reimbursements:create | Club | 401/403 or scoped absence |
|  `/api/members` | POST | CA | members:invite | Club | 401/403 or scoped absence |
|  `/api/members` | PATCH | CA | roles:assign / members:remove | Club | 401/403 or scoped absence |
|  `/api/notifications/preferences` | GET | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/notifications/preferences` | PATCH | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/notifications` | GET | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/notifications` | PATCH | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/notifications` | DELETE | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/notifications/stream` | GET | CA, T, P, S, F, M | notifications:view | Club | 401/403 or scoped absence |
|  `/api/organizations` | POST | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/platform/integrity` | GET | PA | platform:analytics:read + platform:organizations:read | Platform | 401/403 |
|  `/api/platform/organizations` | GET | PA | platform:organizations:read | Platform | 401/403 |
|  `/api/platform/organizations` | PATCH | PA | platform:organizations:manage + step-up | Platform | 401/403 |
|  `/api/platform/overview` | GET | PA | platform:analytics:read | Platform | 401/403 |
|  `/api/platform/security` | GET | PA | platform:security:manage | Platform | 401/403 |
|  `/api/platform/security` | PATCH | PA | platform:security:manage + step-up | Platform | 401/403 |
|  `/api/platform/users` | GET | PA | platform:users:read | Platform | 401/403 |
|  `/api/profile` | GET | CA, T, P, S, F, M | Active membership | Club | 401/403 or scoped absence |
|  `/api/reimbursements/[id]/receipts` | POST | T, P, F, M | reimbursements:create / reimbursements:approve | Club | 401/403 or scoped absence |
|  `/api/reimbursements/[id]` | GET | CA, T, P, S, F, M | transactions:view / reimbursements:approve / reimbursements:view:own | Club | 401/403 or scoped absence |
|  `/api/reimbursements/[id]` | PATCH | T, P, F | reimbursements:approve | Club | 401/403 or scoped absence |
|  `/api/reimbursements` | GET | CA, T, P, S, F, M | transactions:view / reimbursements:approve / reimbursements:view:own | Club | 401/403 or scoped absence |
|  `/api/reimbursements` | POST | T, M | reimbursements:create | Club | 401/403 or scoped absence |
|  `/api/reports/analytics` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/reports/dashboard` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/reports/export` | POST | CA, T, P | reports:export + step-up | Club | 401/403 or scoped absence |
|  `/api/reports/exports` | POST | CA, T, P | reports:export + step-up | Club and requester | 401/403 or scoped absence |
|  `/api/reports/exports` | GET | CA, T, P | reports:export + step-up | Club and requester | 401/403 or scoped absence |
|  `/api/reports/forecast` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/reports/schedules` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/reports/schedules` | POST | CA, T, P | reports:export + step-up | Club | 401/403 or scoped absence |
|  `/api/reports/templates` | GET | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api/reports/templates` | POST | CA, T, P, S, F | reports:view | Club | 401/403 or scoped absence |
|  `/api` | GET | Any | Public status | Public | Service status |
|  `/api/security/compliance` | GET | CA | security:manage | Club | 401/403 or scoped absence |
|  `/api/security/incidents` | GET | CA, T, P, F | security:manage / security:view | Club | 401/403 or scoped absence |
|  `/api/security/incidents` | POST | CA | security:manage + step-up | Club | 401/403 or scoped absence |
|  `/api/security/incidents` | PATCH | CA | security:manage + step-up | Club | 401/403 or scoped absence |
|  `/api/security/integrity` | GET | CA | security:manage + step-up | Club | 401/403 or scoped absence |
|  `/api/security/sessions` | GET | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/security/sessions` | DELETE | Signed in | Session and handler checks | Personal | 401/403 |
|  `/api/security/threats` | POST | CA | security:manage + step-up | Club | 401/403 or scoped absence |
|  `/api/sponsors` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/sponsors` | POST | CA, T, P | sponsorships:manage | Club | 401/403 or scoped absence |
|  `/api/sponsorships/[id]/installments` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/sponsorships/[id]/installments` | POST | CA, T, P | sponsorships:manage | Club | 401/403 or scoped absence |
|  `/api/sponsorships/[id]/receipts` | POST | CA, T, P | sponsorships:manage | Club | 401/403 or scoped absence |
|  `/api/sponsorships/[id]` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/sponsorships/[id]` | PATCH | CA, T, P | sponsorships:manage | Club | 401/403 or scoped absence |
|  `/api/sponsorships` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/sponsorships` | POST | CA, T, P | sponsorships:manage | Club | 401/403 or scoped absence |
|  `/api/transactions/[id]` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/transactions/[id]` | PATCH | T, P, F | transactions:create / transactions:reverse / transactions:reconcile / transactions:approve | Club | 401/403 or scoped absence |
|  `/api/transactions` | GET | CA, T, P, S, F | transactions:view | Club | 401/403 or scoped absence |
|  `/api/transactions` | POST | T | transactions:create | Club | 401/403 or scoped absence |
|  `/api/transactions/validate` | POST | T | transactions:create | Club | 401/403 or scoped absence |
|  `/api/webhooks` | GET | CA | security:manage | Club | 401/403 or scoped absence |
|  `/api/webhooks` | POST | CA | security:manage + step-up | Club | 401/403 or scoped absence |
|  `/api/workspace-settings` | GET | CA, T, P, S, F, M | Own profile or settings:update for club | Selected membership | 401/403 |
|  `/api/workspace-settings` | PATCH | CA, T, P, S, F, M | Own profile or settings:update for club | Selected membership | 401/403 |
|  `/auth/challenge` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/auth/continue` | page | Signed in | Session | Personal | Sign in or workspace resolution |
|  `/auth/two-factor` | page | Signed in | Session | Personal | Sign in or workspace resolution |
|  `/auth/workspaces` | page | Signed in | Session | Personal | Sign in or workspace resolution |
|  `/dashboard/accounting` | page | CA, T, P, S, F | reports:view + transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/ai` | page | CA, T, P, S, F | reports:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/approvals` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/audit` | page | CA, T, P, F | audit:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/budgets/[id]` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/budgets/new` | page | CA, T | budgets:create | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/budgets` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/dashboard` | page | CA, T, P, S, F, M | notifications:view | Club | /dashboard |
|  `/dashboard/documents` | page | CA, T, P, S, F, M | documents:view / documents:view:own | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/dues` | page | CA, T, P, F, M | transactions:view / transactions:view:own except S | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/events/[id]` | page | CA, T, P, S, F, M | events:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/events/new` | page | CA, T, P, S | events:manage | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/events` | page | CA, T, P, S, F, M | events:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/members/invite` | page | CA | members:invite | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/members` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard` | page | CA, T, P, S, F, M | notifications:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/profile` | page | CA, T, P, S, F, M | session | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/reimbursements/new` | page | T, M | reimbursements:create | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/reimbursements` | page | T, P, F, M | reimbursements:approve / reimbursements:view:own | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/reports` | page | CA, T, P, S, F | reports:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/security` | page | CA, T, P, F | security:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/security/sessions` | page | CA, T, P, S, F, M | session | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/settings` | page | CA | settings:update | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/sponsorships/[id]` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/sponsorships/new` | page | CA, T, P | sponsorships:manage | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/sponsorships` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/transactions/[id]` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/transactions/new` | page | T | transactions:create | Club | Sign in, selection, MFA or unavailable |
|  `/dashboard/transactions` | page | CA, T, P, S, F | transactions:view | Club | Sign in, selection, MFA or unavailable |
|  `/landing/documentation` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/landing/features` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/landing/pricing` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/landing/security` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/landing/support` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/login/platform-admin` | page | Any | Public sign-in | Public | Session to /auth/continue |
|  `/login/club-admin` | page | Any | Public sign-in | Public | Session to /auth/continue |
|  `/login/treasurer` | page | Any | Public sign-in | Public | Session to /auth/continue |
|  `/login/president` | page | Any | Public sign-in | Public | Session to /auth/continue |
|  `/login/secretary` | page | Any | Public sign-in | Public | Session to /auth/continue |
|  `/login/faculty-coordinator` | page | Any | Public sign-in | Public | Session to /auth/continue |
|  `/login/member` | page | Any | Public sign-in | Public | Session to /auth/continue |
|  `/login` | page | Any | Public entry, challenges require valid state | Public | /sign-in |
|  `/onboarding/approved` | page | Signed in | Session | Personal | Sign in or workspace resolution |
|  `/onboarding/pending-review` | page | Signed in | Session | Personal | Sign in or workspace resolution |
|  `/onboarding/register-club` | page | Signed in | Session | Personal | Sign in or workspace resolution |
|  `/onboarding/verification` | page | Signed in | Session | Personal | Sign in or workspace resolution |
|  `/` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/privacy` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/registration-approval` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/reset-password` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/sign-in` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/sign-up` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |
|  `/signup` | page | Any | Public entry, challenges require valid state | Public | /sign-up |
|  `/terms` | page | Any | Public entry, challenges require valid state | Public | Invalid state rejected by auth |

## Fallback routes

Unknown login slugs use not-found. Signed-out requests outside the public list first redirect to sign-in. Signed-in unknown pages and denied workspace pages render Page unavailable. A streamed response may carry HTTP 200 with not-found markup. Server errors use the shared error boundary. Dashboard and admin transitions have loading fallbacks.
