# FLOW frontend functional acceptance

13 December 2026 | **PARTIAL** | localhost only

See [targeted gap closure](FRONTEND_GAPS.md) for subsequent work, including new export and archive results. The counts below describe the earlier run.

## What the counts mean

[Source inventory](FRONTEND_CONTROLS.csv) covers JSX reachable by static TSX imports from App Router pages, layouts, errors, loading and missing-page views. Regenerate with `node scripts/control-inventory.mjs`. The 332 declarations include 104 buttons, 91 links, 70 inputs, 34 selects, 5 text areas, 5 disclosure summaries and 23 forms. 304 carry explicit properties and 28 use native interaction. These are source locations. Loops, roles, dynamic imports and conditional rendering can change the runtime count. A binding alone cannot prove a successful operation.

The focused Chromium suite exercised **86/86 role-control pairs** after real login. Counts exclude login fields, repeated toggles, keyboard shortcuts and the separate workflow tests. Shared controls are counted once per role.

| Role | Checks passed | Coverage |
|---|---:|---|
| Platform Admin | 9 | Theme and search dialog, user search and clear, HTTP 503 and retry |
| Club Admin | 13 | Theme, search dialog, notifications, dues and events |
| Treasurer | 13 | Same, plus separate payment tests |
| President | 13 | Theme, search dialog, notifications, dues and events |
| Secretary | 10 | Theme, search dialog, notifications and events |
| Faculty Coordinator | 13 | Theme, search dialog, notifications, dues and events |
| Member | 15 | Theme, search, notifications, dues, events and recovery from claim HTTP 503 |

## Sidebar scan

Across 65 Chromium role-page visits the first main panel contained 299 visible control instances in the starting fixtures. The scan found no unnamed controls among the button, textbox, combobox, searchbox, spinbutton and checkbox roles matched by the accessibility snapshot check. All 11 visible tables had header cells. All 14 single, enabled Refresh buttons tested returned successful GET responses. Counts can overlap with the focused checks and cannot be added to them.

| Role | Pages | Visible controls | Refresh | Tables |
|---|---:|---:|---:|---:|
| Platform Admin | 6 | 17 | 5 | 4 |
| Club Admin | 13 | 68 | 1 | 1 |
| Treasurer | 13 | 75 | 3 | 1 |
| President | 12 | 57 | 2 | 2 |
| Secretary | 5 | 21 | 1 | 1 |
| Faculty Coordinator | 10 | 38 | 1 | 1 |
| Member | 6 | 23 | 1 | 1 |

The separate accounting browser suite logged 12 passes covering two dashboards, platform audit, populated books, six linked accounting cases, unsupported action denial and opening balances. This suite ran against isolated records.

## Defects corrected

- The platform directory ignores superseded responses, gives search a name and announces failed decisions separately from success.
- The notification drawer distinguishes initial loading from an empty inbox and prevents older fetches overwriting stream updates.
- Contributions announce errors, recover from an aborted request and guard repeat submissions and reversals. Registers disable refresh and export while loading.
- Reimbursement fetch failures no longer render an empty claim table. The creation form guards repeat submission.
- Event cancellation requires confirmation. The result survives removal of the last available action. Errors use alert semantics.

## Verification

- Chromium, Firefox and WebKit each completed the Secretary event scenario. Required date validation, creation, 17 records across two pages, single-result search, filtering, selection, CSV download, sorting, dialog navigation, cancellation dismissal and confirmation, and cancellation persistence after reload passed.
- Each engine also passed three claim groups at 390 px. Private PDF and PNG submission with invalid-content and ownership checks, approval and independently confirmed payment, and rejection with a Member status filter and no settlement. Download bytes and permissions were verified by authenticated HTTP. WebKit needed HTTPS for authenticated navigation. Its isolated test proxy uses a disposable loopback certificate with Git for Windows OpenSSL. No system trust or product cookie setting was changed.
- Chromium passed six club groups including the three claim groups. The remaining three covered category allocation, deactivation, spending and invoice evidence, overdue and partial collection through payment and reversal, and foreign event and receipt denial. Empty results, pending approval, approved, rejected, cancelled, paid, partially paid and overdue records were covered across API and browser checks. A 17-row register verifies pagination only.
- Practical accessibility included Tab, Enter, Ctrl+K, Escape, named dialogs, restored focus, reduced-motion browser settings and the sorted column's aria-sort. Axe reported zero violations on the landing page, Member login, sign-up and password recovery in Chromium. This does not certify all contrast combinations, screen readers or every authenticated state.
- The regression run passed 86 unit tests with zero failures and skips, 18 PostgreSQL accounting groups, 12 Chromium Playwright specs, TypeScript, ESLint, Prisma validation and the production build (66 generated pages). Tests ran in disposable PostgreSQL clusters. No migration was added.

## Repeatable checks

Use the built app with local Garnet and private S3 running. Set PG_BIN_DIR to the installed PostgreSQL bin directory and FLOW_CHECK_REDIS=true. Each invocation below uses npm run test:isolated in a fresh shell with the specified environment variables.

| Run | Environment |
|---|---|
| Focused controls | FLOW_NAV_UI=true, FLOW_ACTION_UI=true, FLOW_NAV_ROLE set to one role enum |
| Sidebar scan | FLOW_NAV_UI=true, FLOW_MENU_UI=true, FLOW_SCAN_UI=true, FLOW_NAV_ROLE set to one role enum |
| Events | FLOW_NAV_UI=true, FLOW_REGISTER_UI=true, FLOW_NAV_ROLE=SECRETARY |
| Club workflows | FLOW_CLUB_UI=true |
| Claims only | FLOW_CLUB_UI=true, FLOW_CLAIMS_ONLY=true |

Set FLOW_BROWSER to chromium, firefox or webkit for the event and claim runs. The initial HTTP WebKit login failed. A claim run timed out before submission and the test now waits for the event options before filling fields. Dues tests use the named combobox. Results above are the successful reruns.

## Limits

Exhaustive acceptance remains open for archived records, true high-volume datasets, every edit and destructive action, export contents and formats, profile and settings mutations, and all role/state/browser combinations. Existing tests for profile navigation and logout are in the earlier report. No production deployment or destructive tests on user data.
