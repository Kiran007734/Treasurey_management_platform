# FLOW targeted frontend acceptance

## Focused closure | 13 December 2026

**Local GO for these workflows. Production NO-GO.** The earlier results below remain historical evidence. The 58 targeted groups and 12 accounting browser checks were reused and excluded from the new totals.

| Remaining item | Status | Verification |
|---|---|---|
| Background delivery | PASS | Treasurer queued a date-filtered CSV, observed Pending, ran the worker, refreshed to Completed and downloaded the exact four matching records on all three engines. Separate database fixtures verified Processing, Retrying, Failed and Expired labels with only one eligible download. |
| Private delivery and error handling | PASS | A Member received 403. Another club and another authorized account received 404. Pending and terminal failure returned 409, missing storage object 404, expired file 410. Invalid worker payload exhausted its attempt and became Failed. Downloads recheck permission, step-up, owner, organization, report and object key. |
| Export contents and load | PASS | The local worker generated CSV, XLSX and a PDF summary for a UTC date range containing 3,000 drafts and excluding a next-day row. Assertions covered CSV count, date exclusion, 25.50 and zero rupee income, spreadsheet row count and numeric amount, decoded PDF INR summary and audited retrieval. A Member profile request succeeded during each batch. Worker batch and profile elapsed times in milliseconds were CSV 2,527 and 1,938, XLSX 900 and 78, PDF 493 and 60. These are concurrent request samples without a latency guarantee. Replaying a job after artifact commit returned the same downloadable report export and one database row. |
| Profile and club edits | PASS | Member name and Club Admin club name saved and persisted after reload. Cancel discarded edits on Chromium, Firefox and WebKit. Rejected invalid phone, extra role, wrong membership, Member read and Treasurer club edit. Concurrent profile and club saves each yielded one success, one conflict and one audit. Stale follow-up rejected. |
| Risky mutations | PASS for selected combinations | Concurrent notification deletion, denied foreign deletion and invalid restore. Paid and rejected claims resisted further approval. Racing payment requests yielded one successful payment, one payment audit and one ledger entry. Same-key and matching pending export requests shared one job and one audit. Conflicting key reuse rejected. Earlier tests cover filtered corrections, archives, cancelled events and closed budgets. |
| Register memory | PASS for measured case | Chromium reported 5,001 transactions and a search narrowed the table to one row in 17 ms. Navigation through count verification and heap collection took 2,304 ms. Post-GC JS heaps were 2,691 KiB on the dashboard and 5,080 KiB on the register. Different pages, one sample, no peak or leak measurement. |
| Additional optimization | NOT REQUIRED for measured case | No demonstrated bottleneck justified virtualization or caching. Full register filtering and export still scale with row count. Offset paging under concurrent writes remains a limitation. |
| External delivery | BLOCKED for production | This run used local private S3-compatible storage. Production object lifecycle, real mail delivery and hosting require separate operational acceptance. |

### Verification and boundaries

22 focused groups passed with zero remaining failures. These comprise 6 API and concurrency groups, 6 worker and storage groups, 1 Chromium register sample and 3 browser workflows per engine across Chromium, Firefox and WebKit. The register sample preceded the session timestamp fix. Other groups passed on the rebuilt app. npm test passed 86 of 86 with zero skipped. ESLint, TypeScript, Prisma validation and production build passed with 67 static pages generated. Local startup confirmed Garnet connectivity, private storage read/write and anonymous denial. GET /api/health/readiness returned HTTP 200 with ready true. The inventory includes 352 source declarations, 60 pages, 83 API route files and 129 HTTP methods. These counts do not represent runtime clicks.

The list shows the latest 30 personal requests. Access expires 24 hours after completion. Expiration restricts download and leaves object retention to storage policy. A completion notification is separate from file availability. The tests use the authenticated worker endpoint and exercise retrieval in FLOW. They do not certify scheduled recipient delivery, every combination of roles, or sustained production load.

The initial fixture tried to insert a paid claim directly and was rejected by PostgreSQL. The replacement uses submission, approval and settlement. The first profile run returned 409 because every authenticated read updated the identity timestamp. Synchronization now records session start once and avoids replaying stale profile data. Empty optional contact values round-trip as null. Better Auth session verification, MFA, role rules and accounting logic remain intact. No migrations or changes to existing users or financial records were needed. Writes used fresh isolated PostgreSQL clusters and unique local object keys.

### Files changed in this follow-up

- `src/app/api/reports/exports/route.ts` implements scoped queue deduplication, status, authorized streaming and audit.
- `src/server/jobs/worker.service.ts` and `src/server/reports/export-pipeline.service.ts` carry UTC filters into generation and reuse committed manual exports on retry.
- `src/components/flow/workspace/ReportsWorkspace.tsx` and `src/components/flow/workspace/BackgroundExports.tsx` provide request, status, refresh and download controls.
- `src/app/api/workspace-settings/route.ts` validates edits, permissions, membership and revision, then saves with audit. `src/server/auth/auth.service.ts` prevents false revision changes from routine authenticated reads.
- `src/components/flow/workspace/SettingsEditor.tsx`, `src/components/flow/workspace/ProfileWorkspace.tsx` and `src/components/flow/workspace/LiveWorkspacePage.tsx` connect editable profile and club fields to those endpoints.
- `tests/support/frontend-closure.mjs`, `tests/support/isolated-dependencies.mjs` and `tests/support/role-workflows.mjs` implement focused browser, database and worker cases with isolated dependencies.
- `scripts/route-inventory.ts` recognizes the shared export guard and conditional club permission. Regenerated `docs/FRONTEND_ROUTES.md` and `docs/FRONTEND_CONTROLS.csv`. Updated `docs/FRONTEND_GAPS.md` and `docs/FRONTEND_ACCEPTANCE.md` with evidence.

### Repeat the focused checks

Use the built local app, local storage and PostgreSQL tools. In a fresh PowerShell session set PG_BIN_DIR and FLOW_CHECK_REDIS as below in the earlier run, then run

```powershell
$env:FLOW_GAPS = "true"
$env:FLOW_CLOSURE = "true"
$env:FLOW_BROWSER = "chromium"
foreach ($case in "risks","files","memory","browser") {
  $env:FLOW_CASE = $case
  npm.cmd run test:isolated
  if ($LASTEXITCODE) { throw "Failed $case" }
}
foreach ($engine in "firefox","webkit") {
  $env:FLOW_BROWSER = $engine
  npm.cmd run test:isolated
  if ($LASTEXITCODE) { throw "Failed $engine" }
}
```

## Earlier acceptance snapshot

13 December 2026 | **PARTIAL** | Production **NO-GO**

The local build restarted on port 3000. GET /api/health/readiness returned HTTP 200 and ready true. Test identities, changes, archives, session revocations and financial postings used newly provisioned PostgreSQL clusters and isolated Garnet. No changes to Better Auth, the accounting engine or migrations. No external delivery or deployment.

## Evidence and outstanding work

| Area | Result | Evidence and boundary |
|---|---|---|
| Edits and destructive actions | PARTIAL | Confirmed category rename and deactivation, dismissal with unchanged database value, event snapshot, cancellation, sponsor closure, session revocation, platform suspension, duplicate denial, restoration and incident progression. Also checked membership suspension, reactivation and removal, notification soft deletion, private document actions and six accounting return cases. Not every role, interrupted submission or concurrent mutation was exercised. |
| Archives | PASS for tested operations | Archived notification disappears from the inbox, remains in history and can be restored. Archived documents are visible to authorized staff, denied to another Member and restorable. Soft deletion hides the document and retains its row. A 90.00 allocation fell to zero active allocation on closing and stayed zero after archiving. The archived budget remained readable. There is no budget restore operation. Historical financial linkage was verified by the accounting browser suite. |
| Volume | PASS for 1,000-row fixtures | Seven isolated datasets. Register paging, sorting and search, claims paging and filtered correction, contribution paging and status filtering, document paging and search, notification pagination, global unread count and bulk read/archive. Timing samples below are local observations. |
| Direct exports | PASS for tested files | Full and empty CSV, XLSX and PDF. The populated fixture has 1,000 drafts and one approved INR 31.50 receipt. CSV checks include a foreign reference exclusion, quoted formula-like text, row counts, reference and income. XLSX checks include row count, numeric amount and summary. PDF checks decode the actual summary text including INR. PDF is a brief. The UTC leap-day CSV excludes the approved receipt and includes all in-range drafts. Reversed ranges and Member export denied. |
| Background exports | PARTIAL | Verified queue creation for CSV, XLSX and PDF, schedule and template persistence, and audit entries. No end-to-end asynchronous delivery or comparison of worker-generated files. |
| Settings | PARTIAL | API checks cover integration configuration with MFA, Member denial, notification preference creation, validation, update, user isolation and audit. Theme survives reload in browser storage. Other-device revocation requires confirmation, denies another user and creates a security event. Profile and organization settings screens expose read-only identity and connection data. There is no general profile or club edit form to exercise. Browser-local theme changes have no server audit. No provider connection was made. |
| Browser coverage | PASS for selected scenarios | Authenticated filtered CSV, session revocation, theme persistence, sponsor closure, snapshot editing, cancellation, and category deactivation ran on Chromium, Firefox and WebKit. Platform and volume checks used Chromium. Cross-engine API checks are shared test setup and HTTP assertions. |

## Counts

58 passing test groups across the successful targeted runs. Counts include setup assertions and repeated cross-engine scenarios. They do not measure unique buttons.

| Mode | Chromium | Firefox | WebKit |
|---|---:|---:|---:|
| Base | 25 | 2 | 2 |
| Volume and platform | 8 | - | - |
| Lifecycle | 5 | 5 | 5 |
| Edits | 2 | 2 | 2 |

The affected accounting browser suite separately logged 12 passes. TypeScript, ESLint and production build passed with 66 generated pages. The previous 86 unit tests, 18 PostgreSQL accounting groups and 12 Playwright regression specs were reused as historical evidence. The updated [inventory](FRONTEND_CONTROLS.csv) has 342 declarations, 314 explicit and 28 native.

Earlier failures included HTTP 400 on all direct exports, an integration fixture without required step-up, an incorrect 100-row minimum for the default 50-transaction request, browser timeouts in the combined request window and an isolated application startup failure during concurrent launches. The test harness now uses an enrolled Club Admin, requests 200 transactions explicitly and separates volume runs. Sequential reruns passed with rate limits enabled.

## Volume observations

Each collection had at least 1,000 records. Timings in milliseconds include browser navigation through network idle. The interaction column covers a sequence of actions, including a persisted correction for claims. API timings are independent first requests, including JSON parsing.

| Dataset | First API rows | API ms | Page ms | Interaction ms |
|---|---:|---:|---:|---:|
| Transactions | 200 | 37 | 1188 | 171 |
| Members | 200 | 32 | 1072 | 145 |
| Events | 200 | 31 | 1187 | 126 |
| Documents | 100 | 23 | 992 | 865 |
| Reimbursements | 1000 | 106 | 778 | 292 |
| Contributions | 1000 | 99 | 879 | 157 |
| Notifications | 100 | 26 | Drawer | Untimed |

Registers load ordered batches before client filtering and export. Claims and dues display 25 records per page with totals across the filtered set. Documents and notifications use 100-row windows. Very large registers can still use substantial memory. Offset pagination does not guarantee a consistent snapshot during concurrent writes.

## Defects corrected

- Report audit writes used an unsupported resource enum and failed. Report actions now use SYSTEM with specific action names. CSV and Excel keep a header for empty results. CSV includes summary values and escapes formula-like text. Currency is preserved as INR in the PDF brief. The PDF font still limits non-Latin text. Export dates use inclusive UTC days and apply to direct files only.
- Registers silently omitted later records. Notification totals counted only loaded items. Claim follow-up buttons ignored the active filter. Closed sponsorships and cancelled events continued to offer edits.
- Added confirmations and submission guards. Session revocation records a user security event. Document changes enforce scoped folders and restrict scan decisions to the processor. Document, preference, notification, event, sponsorship, and platform changes now commit with their audit entries. Platform decisions and budget closure check the previous state.

## Reproduction

Use a built workspace and the existing local test dependencies. Run one invocation at a time in PowerShell with the environment below. Choose one mode flag per run and clear it before changing modes. Base uses no mode flag.

```powershell
$env:PG_BIN_DIR = (Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS = "true"
$env:FLOW_GAPS = "true"
$env:FLOW_BROWSER = "chromium"
npm.cmd run test:isolated
```

Use FLOW_VOLUME_ONLY=true for Chromium volume and platform checks, FLOW_LIFECYCLE_ONLY=true for lifecycle checks, and FLOW_EDITS_ONLY=true for event and category browser edits. Other supported FLOW_BROWSER values are firefox and webkit. The separate accounting suite uses FLOW_BOOKS_UI=true in a fresh shell with PG_BIN_DIR and FLOW_CHECK_REDIS.

## Files changed

- `src/components/flow/NotificationCenter.tsx`
- `src/components/flow/PlatformAdminWorkspace.tsx`
- `src/server/reports/export.service.ts`
- `src/app/api/documents/route.ts`
- `src/app/api/events/route.ts`
- `src/app/api/members/route.ts`
- `src/app/api/notifications/route.ts`
- `src/app/api/transactions/route.ts`
- `src/app/dashboard/accounting/Books.tsx`
- `src/components/flow/workspace/ClubFiles.tsx`
- `src/components/flow/workspace/DocumentsWorkspace.tsx`
- `src/components/flow/workspace/DuesWorkspace.tsx`
- `src/components/flow/workspace/LiveDetailWorkspace.tsx`
- `src/components/flow/workspace/LiveWorkspacePage.tsx`
- `src/components/flow/workspace/ReimbursementsWorkspace.tsx`
- `src/components/flow/workspace/ReportsWorkspace.tsx`
- `src/components/flow/workspace/SecuritySessionsWorkspace.tsx`
- `src/app/api/budgets/[id]/route.ts`
- `src/app/api/documents/[id]/route.ts`
- `src/app/api/events/[id]/route.ts`
- `src/app/api/notifications/preferences/route.ts`
- `src/app/api/platform/organizations/route.ts`
- `src/app/api/platform/security/route.ts`
- `src/app/api/reports/export/route.ts`
- `src/app/api/reports/exports/route.ts`
- `src/app/api/reports/schedules/route.ts`
- `src/app/api/reports/templates/route.ts`
- `src/app/api/security/sessions/route.ts`
- `src/app/api/sponsorships/[id]/route.ts`
- `src/app/api/events/[id]/finance/route.ts`
- `tests/support/frontend-gaps.mjs`
- `tests/support/isolated-dependencies.mjs`
- `tests/support/return-workflows.mjs`
- `tests/support/role-workflows.mjs`
- `docs/FRONTEND_ACCEPTANCE.md`
- `docs/FRONTEND_CONTROLS.csv`
- `docs/FRONTEND_FUNCTIONAL.md`
- `docs/FRONTEND_GAPS.md`
