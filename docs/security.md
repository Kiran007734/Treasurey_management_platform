# FLOW security architecture

FLOW is designed for tenant-isolated financial data. It is compliance-ready architecture, not a claim of regulatory certification.

- Clerk is the identity boundary; every protected API resolves a server-side session, active membership, organization status, role, permission, and—where required—recent step-up authentication.
- Roles with financial or platform authority require MFA. Exports, webhook management, integrations, incident actions, and audit-integrity verification require a fresh step-up factor.
- Mutations require a session-bound CSRF HMAC token plus same-origin validation. Rate-limit rules cover authentication, MFA, exports, transactions, approvals, and administrative actions. The in-memory limiter is for one process only; production must connect the declared Redis-compatible adapter.
- `src/proxy.ts` generates a fresh nonce for every page request and supplies a strict CSP to both Next’s renderer and the browser. Production CSP has no `unsafe-inline` or `unsafe-eval`; COOP, COEP, CORP, HSTS, frame, MIME, referrer, and permissions headers are also set.
- Every tenant-owned repository/API query includes `organizationId`. Document, report, job, webhook, activity, AI, and export paths all enforce this scope; platform-wide institution analytics is separately restricted to `PLATFORM_ADMIN`.
- Sensitive field and integration secret helpers use AES-256-GCM. Keep encryption keys out of source control, rotate by version, and use a managed secret store in production.
- Audit records are append-only at the application boundary. Each write receives a monotonically increasing per-organization integrity sequence, previous hash, and a secret-backed HMAC-SHA-256 chain hash (`AUDIT_SIGNING_KEY`). `/api/security/integrity` verifies continuity and reports tampering or missing rows.
- Financial history is immutable: corrections are reversals and ledger integrity checks validate sequence, hash continuity, transaction/reversal linkage, and balance consistency.
- Threat signal ingestion creates deduplicated security incidents for repeated MFA/login failures, impossible travel, excess export/download volume, cross-tenant attempts, and privilege escalation. Signals flag for review; they do not make unreviewed financial decisions.

Production must additionally enforce least-privilege database roles, TLS 1.3 at the edge and database, encrypted database/storage/backups, private S3 buckets, secret rotation, a managed DDoS/CDN layer, and centralized structured logging/alerting.
