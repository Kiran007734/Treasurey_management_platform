# Reports

The reporting layer is intentionally split into deterministic services:

- analytics.service.ts aggregates settled ledger movement into cash flow, category, and approval metrics.
- health-score.service.ts produces a bounded financial-health score and explainable recommendations.
- forecasting.service.ts provides moving-average cash forecasts and scenario stress tests.
- reporting.service.ts composes executive narratives and financial statements.
- snapshot.service.ts creates daily organization-scoped dashboard snapshots.
- scheduled-report.service.ts normalizes recipients and calculates local 08:00 delivery times.
- export.service.ts generates CSV, XLSX, and PDF files on the server.

All dataset reads pass through report-data.service.ts, which resolves the organization from
the authenticated TenantContext. Export and schedule mutations require the existing CSRF,
origin, permission, MFA step-up, and audit boundaries.
