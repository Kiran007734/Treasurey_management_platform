# API contract

API routes should follow this order:

1. create a request/correlation ID;
2. authenticate the Clerk session;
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
- /api/reimbursements, /api/budgets, /api/sponsorships, and /api/sponsorships/:id/receipts for governance workflows;
- /api/events/:id/finance for event settlement summaries;
- /api/notifications for user-scoped notification reads;
- /api/reports/dashboard, /api/reports/analytics, and /api/reports/forecast for tenant-scoped intelligence;
- /api/reports/export for audited PDF, XLSX, and CSV downloads;
- /api/reports/templates and /api/reports/schedules for reusable and recurring report definitions;
- /api/auth/session and /api/webhooks/clerk for identity synchronization.
