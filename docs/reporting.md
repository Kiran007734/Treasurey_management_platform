# Reporting and analytics

The Reports workspace is the operational surface for financial intelligence. It loads
tenant-scoped metrics from /api/reports/dashboard, displays cash flow and category trends,
and links executive insights to the forecasting services.

Metrics use the active tenant's persisted records. Cash-flow aggregation includes settled
transactions, budget utilization uses active budgets, sponsorship collection uses committed
or received agreements, and pending approvals are counted from submitted/under-review
transactions. The health score omits indicators without supporting records and appears only
when at least four of its eight defined indicators are available. Audit compliance and cash
flow stability are not currently derived as score inputs. Evidence coverage measures settled
expense transactions with a linked transaction attachment.

The forecast uses actual daily net movement over the recent seven calendar days, counting
inactive days as zero. The UI displays it only after seven distinct transaction days were
observed within the prior 30 days; the output is a model projection, not a guaranteed balance.
Empty or sparse data is shown as an empty/insufficient-data state rather than sample financial
values.

## Export flow

1. The client requests a short-lived CSRF token from /api/auth/csrf.
2. The export request is sent to /api/reports/export with a requested pdf, xlsx, or csv format.
3. The API re-checks the Better Auth session, tenant membership, reports:export permission, origin,
   CSRF token, and MFA step-up.
4. The server loads the organization dataset, generates the file, and appends an audit event
   before returning the download.

## Scheduled delivery

The schedule dialog posts a normalized report definition to /api/reports/schedules. Recipient
addresses are deduplicated and lowercased; delivery times are calculated at 08:00 in the server's
configured local timezone. A worker can later claim active rows whose nextRunAt is due, generate
the requested format, deliver it through the approved email provider, and advance the next run.

The pure functions in tests/unit/reporting.test.ts cover aggregation, cumulative cash flow,
health recommendations, forecasting, snapshots, and schedule normalization without requiring a
database connection.
