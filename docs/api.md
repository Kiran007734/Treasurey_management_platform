# API contract

API routes should follow this order:

1. create a request/correlation ID;
2. authenticate the Better Auth session;
3. resolve the organization membership and TenantContext;
4. validate input with the feature schema;
5. check permissions and business invariants;
6. call a service/repository inside a transaction where needed;
7. append audit records for sensitive actions;
8. return a typed data or sanitized error response.

src/server/api/response.ts provides the common response shape.

Implemented route families include:

- /api/transactions for validated transaction drafts and creation;
- /api/approvals for the tenant-scoped approval inbox and policy-aware decisions;
- /api/reimbursements, /api/reimbursements/:id/receipts, /api/budgets, and /api/budgets/:id for tenant-scoped reimbursement and budget governance workflows; budget detail PATCH supports approved category adjustments plus close/archive transitions;
- /api/sponsorships, /api/sponsorships/:id, /api/sponsorships/:id/installments, and /api/sponsorships/:id/receipts for tenant-scoped sponsorship pipeline, installment, and receipt workflows;
- /api/events/:id/finance for event settlement summaries;
- /api/notifications for user-scoped notification reads;
- /api/reports/dashboard, /api/reports/analytics, and /api/reports/forecast for tenant-scoped intelligence;
- /api/reports/export for audited PDF, XLSX, and CSV downloads;
- /api/reports/templates and /api/reports/schedules for reusable and recurring report definitions;
- /api/members/invitations/accept for verified-email invitation acceptance and membership activation;
- /api/auth/[...all] and `/api/security/sessions` for Better Auth identity and session management.

Invitation acceptance accepts a one-time token from `/signup?invitation=...` only after the active auth provider has established a session with a verified primary email matching the invitation. The server hashes the token, checks pending status, expiry, organization availability, and tenant membership atomically, then records an audit event. Tokens are never returned in API responses or audit metadata.

Member invitation creation rejects an already-active member and an existing non-expired pending invitation for the same normalized organization email. Member update validation and missing-member responses use typed validation/not-found errors.
