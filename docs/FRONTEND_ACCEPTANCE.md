# FLOW frontend acceptance

## Focused follow-up | 13 December 2026

**PASS for the requested local cases. Broader acceptance PARTIAL. Production NO-GO.** 22 focused groups passed, including nine authenticated browser workflows across Chromium, Firefox and WebKit. Profile and club edits, private background exports, concurrent mutations and a 5,001-row register are covered in [the evidence report](FRONTEND_GAPS.md). The current [inventory](FRONTEND_CONTROLS.csv) contains 352 control declarations. External providers and sustained production load remain unverified. The rest of this page records earlier runs.

## Earlier acceptance snapshot

13 December 2026

See [targeted gap closure](FRONTEND_GAPS.md) for the latest results. See the [functional follow-up](FRONTEND_FUNCTIONAL.md) for the earlier control counts, fixes and cross-browser results.

**Local use GO for verified workflows. Broader frontend acceptance PARTIAL. Production NO-GO.** No deployment, migration, database reset or financial data conversion was performed. Authenticated tests used generated test identities on private PostgreSQL clusters and a local Redis-compatible Garnet process. The dedicated file tests used local private S3-compatible storage. No production records, credentials or OTPs are included in this report.

## Routes and access

The [route inventory and seven role menus](FRONTEND_ROUTES.md) covers 60 page files, 82 route handlers and 126 HTTP method exports. The dynamic login page resolves seven role slugs. The Better Auth catch-all is listed once per exported method. The matrix documents entry guards. Record authorization and business conditions still apply in services.

- The six club roles share /dashboard. Platform Admin uses /admin/analytics. The old /dashboard/dashboard path redirects to /dashboard. No duplicate dashboard trees were added.
- Each dashboard page now resolves server permissions. Membership selection uses the authenticated user. React shares the context within the request only. Platform authorization uses the existing grant and MFA checks. Denied pages use the shared unavailable page. Missing sessions, incomplete MFA and workspace selection retain separate handling.
- The Club Admin approval queue is read-only. The Secretary cannot issue invitations. Faculty oversight does not grant event or budget creation. Members see personal contributions and claims. The Platform Admin menu includes the existing integrity checks. Account controls are in the profile menu. Club settings remain restricted. Accounting still contains the accounts, journals and trial balance. No new privileges were granted.
- A shared drawer, keyboard search, theme control, organization-aware breadcrumbs and profile menu now serve the portals. Search uses permitted navigation destinations, with no private record index. Mobile navigation restores focus after Escape. Link prefetching is limited to reduce requests during navigation.

## What changed

- Added design tokens and responsive workspace styles for buttons, metrics, panels, inputs, tables, status messages, dialogs, loading and empty states. Added a skip link, visible focus, accessible current-page indicators and reduced-motion rules. Restored the mobile primary action. Removed misleading notification indicators and a link to settings that most roles could not use.
- Fixed missing dues totals, inaccurate page titles and dead-end draft saves. The Treasurer can open the saved record, append eligible files and submit a draft. Approval decisions have a confirmation step. Reviewers can filter claims, review evidence and start a payment for a selected approved claim. Only the existing approval and posting services can change financial state.
- Added record pagination, page selection, filter reset, sortable record labels and a focus-managed detail drawer. CSV values with formula prefixes are escaped. The transaction register uses the latest 200 records. Documents return the latest 100 matches. Page controls work on loaded data.
- Document transfer now uses an authenticated same-origin upload, avoiding cross-origin browser requests blocked by the existing security policy. Owner, size, type and hash are checked. Browser downloads are restricted to eligible documents. Legacy bodyless upload tickets remain supported for the owner. File search is debounced. This change required limited document handler changes. The dashboard service also summarizes existing contribution balances.
- Preserved the public portal options, registration, Better Auth, permissions, approval policy, financial posting, immutable journal history and existing routes.

## Evidence

| Status | Check | Observed result |
|---|---|---|
| PASS | Live local app | Chromium on localhost:3000 returned HTTP 200, seven login links, six viewport checks and zero page exceptions. Readiness returned true. |
| PASS | Static checks | ESLint, TypeScript, Prisma validation and production build completed. Next generated 66 static page outputs. |
| PASS | Automated tests | 86 passed, 0 failed, 0 skipped. 18 additional PostgreSQL accounting groups passed. |
| PASS | Playwright | 12 passed, 0 failed. Includes keyboard activation for all seven login choices and Member registration, reload, browser history and an invalid portal. |
| PASS | Sign-in and navigation | 7 of 7 roles. Real password login and recovery code where enrolled, destination, profile menu, workspace profile and sessions for club roles, mobile drawer and Escape focus, refresh, active links, breadcrumbs, command search, history, denial and logout. |
| PASS | Responsive dashboards | 42 of 42 role and width combinations at 1440, 1280, 1024, 768, 390 and 375 pixels. Checked document width, menu mode and visible current page title. |
| PASS | Sidebar destinations | 65 role-specific links. Platform Admin 6, Club Admin 13, Treasurer 13, President 12, Secretary 5, Faculty Coordinator 10 and Member 6. Checked active links, headings, API failures, visible alerts and page overflow at 1280, 768 and 375 pixels. These 195 layout checks do not establish full functionality of every control. |
| PASS | Access boundaries | 42 signed-out protected pages redirected, 121 protected API or service method checks denied access and 28 page restrictions rejected a signed-in Member or Secretary. Platform and club scope separation also exercised in each portal run. |
| PASS | Event register | Secretary created an event in Chromium. With 17 test records the register showed 15 then 2 rows. Search, filter, selection, CSV download, sorting, dialog and detail navigation passed. |
| PASS | Club workflows | Five PostgreSQL and Chromium groups covering private receipts and reviewer access, claim approval and payment, category and transaction evidence, individual dues, and foreign event and attachment denial. |
| PASS | Document workflows | Two focused suites. Real local PDF transfer, file search, three scan pipeline jobs, second-member denial, pending download denial and concurrent completion creating one pipeline. |
| PASS | Regression suite | The full isolated run exited successfully. It exercised authentication, email reset, seven-role checks, transaction rejection and approval races, tenant isolation, audit rollback, scheduler overlap, worker recovery and retry. |
| PARTIAL | Broad module acceptance | Direct navigation was sampled beyond the sidebar. Not every secondary action, record state, destructive control, export format, date range or role and organization combination was exercised. Exhaustive assistive technology and contrast certification and production performance benchmarks remain outside this run. Selected cross-browser checks are recorded in the follow-up. |
| BLOCKED | External acceptance | Production mail delivery, private storage, live malware scanning and OCR, hosted infrastructure and recovery drills are outside local acceptance. A queued scan is not a clean verdict. Approved general-document download has not been verified end to end. Receipt retrieval was verified byte for byte. |

## Issues encountered

The first mobile runs found missing focus restoration and hidden actions. The initial payment assertion matched both a filter option and the paid row. It now checks the table. A file test initially began before the client had loaded the document list. The test now waits for the hydrated empty state. Rapid multi-user and public reload tests hit the rate limit. Reruns used isolated per-role clusters and respected request windows. No limiter, MFA or authorization control was disabled to make tests pass.

## Windows commands

Use the existing configured project root. Run the build with the local web process stopped. The isolated checks require PostgreSQL tools, Garnet and Chromium. File tests additionally require the running local store. Use a fresh PowerShell session so no unrelated test modes are enabled.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run db:validate
npm.cmd run build
.\scripts\start-local.ps1
(Invoke-RestMethod http://localhost:3000/api/health/readiness).data.ready
node --import tsx scripts/route-inventory.ts
$env:FLOW_E2E_PORT='3117'
$env:FLOW_E2E_BUILT='true'
npm.cmd run test:e2e -- --workers=1
$env:PG_BIN_DIR=(Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS='true'
function Invoke-FlowAcceptance([string[]]$Modes) {
  try {
    foreach($mode in $Modes) { Set-Item -Path "Env:FLOW_$mode" -Value 'true' }
    npm.cmd run test:isolated
    if ($LASTEXITCODE) { throw "Acceptance failed for $Modes" }
  } finally {
    foreach($mode in $Modes) { Remove-Item -LiteralPath "Env:FLOW_$mode" }
  }
}
Invoke-FlowAcceptance @('ACCOUNTING_ONLY')
Invoke-FlowAcceptance @('CHECK_PORTAL_BROWSERS')
Invoke-FlowAcceptance @('ROUTE_UI')
Invoke-FlowAcceptance @('CLUB_UI')
Invoke-FlowAcceptance @('CLUB_UI','FILE_UI')
Invoke-FlowAcceptance @('CHECK_DOCUMENTS_ONLY')
foreach ($role in @('MEMBER','CLUB_ADMIN','TREASURER','PRESIDENT','SECRETARY','FACULTY_COORDINATOR','PLATFORM_ADMIN')) {
  $env:FLOW_NAV_ROLE=$role
  Invoke-FlowAcceptance @('NAV_UI')
  Invoke-FlowAcceptance @('NAV_UI','MENU_UI')
}
$env:FLOW_NAV_ROLE='SECRETARY'
Invoke-FlowAcceptance @('NAV_UI','REGISTER_UI')
Remove-Item Env:FLOW_NAV_ROLE
```

## Files touched

- `docs/FRONTEND_ACCEPTANCE.md`
- `docs/FRONTEND_ROUTES.md`
- `scripts/route-inventory.ts`
- `src/app/admin/layout.tsx`
- `src/app/admin/loading.tsx`
- `src/app/api/documents/[id]/download/route.ts`
- `src/app/api/documents/[id]/upload/route.ts`
- `src/app/dashboard/accounting/page.tsx`
- `src/app/dashboard/ai/page.tsx`
- `src/app/dashboard/approvals/page.tsx`
- `src/app/dashboard/audit/page.tsx`
- `src/app/dashboard/budgets/[id]/page.tsx`
- `src/app/dashboard/budgets/new/page.tsx`
- `src/app/dashboard/budgets/page.tsx`
- `src/app/dashboard/dashboard/page.tsx`
- `src/app/dashboard/documents/page.tsx`
- `src/app/dashboard/dues/page.tsx`
- `src/app/dashboard/events/[id]/page.tsx`
- `src/app/dashboard/events/new/page.tsx`
- `src/app/dashboard/events/page.tsx`
- `src/app/dashboard/layout.tsx`
- `src/app/dashboard/loading.tsx`
- `src/app/dashboard/members/invite/page.tsx`
- `src/app/dashboard/members/page.tsx`
- `src/app/dashboard/page.tsx`
- `src/app/dashboard/profile/page.tsx`
- `src/app/dashboard/reimbursements/new/page.tsx`
- `src/app/dashboard/reimbursements/page.tsx`
- `src/app/dashboard/reports/page.tsx`
- `src/app/dashboard/security/page.tsx`
- `src/app/dashboard/security/sessions/page.tsx`
- `src/app/dashboard/settings/page.tsx`
- `src/app/dashboard/sponsorships/[id]/page.tsx`
- `src/app/dashboard/sponsorships/new/page.tsx`
- `src/app/dashboard/sponsorships/page.tsx`
- `src/app/dashboard/transactions/[id]/page.tsx`
- `src/app/dashboard/transactions/new/page.tsx`
- `src/app/dashboard/transactions/page.tsx`
- `src/app/error.tsx`
- `src/app/layout.tsx`
- `src/app/not-found.tsx`
- `src/app/page.tsx`
- `src/app/route-map.md`
- `src/app/workspace-shell.css`
- `src/components/flow/CommandPalette.tsx`
- `src/components/flow/DashboardHome.tsx`
- `src/components/flow/FlowSignOutButton.tsx`
- `src/components/flow/NotificationCenter.tsx`
- `src/components/flow/Sidebar.tsx`
- `src/components/flow/StudentAuth.tsx`
- `src/components/flow/Surface.tsx`
- `src/components/flow/Topbar.tsx`
- `src/components/flow/workspace/ApprovalCenter.tsx`
- `src/components/flow/workspace/DocumentsWorkspace.tsx`
- `src/components/flow/workspace/DuesWorkspace.tsx`
- `src/components/flow/workspace/LiveDetailWorkspace.tsx`
- `src/components/flow/workspace/LiveWorkspacePage.tsx`
- `src/components/flow/workspace/ReimbursementsWorkspace.tsx`
- `src/components/flow/workspace/TransactionForm.tsx`
- `src/components/layouts/DashboardShell.tsx`
- `src/server/auth/dashboard-access.ts`
- `src/server/dashboard/dashboard.service.ts`
- `tests/e2e/portal-links.spec.ts`
- `tests/support/club-workflows.mjs`
- `tests/support/isolated-dependencies.mjs`
- `tests/support/navigation.mjs`
- `tests/support/role-workflows.mjs`
- `tests/support/route-boundaries.mjs`
