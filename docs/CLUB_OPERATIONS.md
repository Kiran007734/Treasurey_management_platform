# Club operations

## Receipts and invoices

- Open Reimbursements and submit a claim with an optional club event. The claimant and authorized reimbursement reviewers can open the receipts. Other members cannot read them.
- Create a transaction with invoices or receipts. The creator can append files while it remains a draft. Users with club transaction viewing and document download permission can retrieve the files. There is no overwrite or delete action.
- Attach up to five files per record. Use PDF, JPG, JPEG or PNG, up to 10,000,000 bytes each. Images have a 25 megapixel limit. Use unencrypted PDFs. Wait for the security scan and successful upload before submitting. A staged upload alone is not a submitted claim.
- File names, declared types and decoded contents must match. Downloads require a session, organization and record access checks, and a matching file hash. Private objects are never shared through permanent public URLs.
- For event totals, use Events ? Finances. This tab uses posted activity. A manually entered snapshot is separate. A claim and its later settlement should not count as two expenses.

## Member dues

Use [Dues](http://localhost:3000/dashboard/dues) in the running application. A Treasurer selects the member, amount, due date and optionally an event. Members see their own history. Club Admin, President and Faculty Coordinator have oversight. Secretary and Platform Admin roles alone do not grant dues access.

Record each receipt using its actual unique payment reference. Submit it for independent approval under the existing transaction rules. A request, draft or pending payment does not increase income. A low-value transaction requiring Treasurer approval needs a second eligible Treasurer. Repeated requests with the same idempotency key and payload return the same transaction. Use the same reference for retries. Two distinct references for the same real payment cannot always be distinguished from two genuine installments.

Filter by member or event to check collections and amounts outstanding. Due dates use UTC. A partially paid request can also be overdue. To correct a posted receipt, use the authorized transaction reversal with a reason, then record the correct replacement if appropriate. The original remains in history. Historical collections without an explicit assignment are not attributed to individuals.

## Budgets

Club Admins and Treasurers can add a category to a club budget. Confirm the increase to the total allocation. Rename a category before use. Deactivate used categories to prevent further spending while retaining history, existing allocations and reversal support. Allocation changes remain subject to the existing adjustment permissions. Select the budget and active category when creating a linked expense.

## Local verification

Use the existing configured Windows environment with PostgreSQL tools, Chromium, Garnet, local private S3-compatible storage and Windows Defender. Run in the repository root. Do not point these tests at production services.

```powershell
npm.cmd run db:validate
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
.\scripts\start-local.ps1
$env:PG_BIN_DIR=(Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS="true"
npm.cmd run test:isolated
$env:FLOW_ACCOUNTING_ONLY="true"
npm.cmd run test:isolated
Remove-Item Env:FLOW_ACCOUNTING_ONLY
$env:FLOW_CLUB_UI="true"
npm.cmd run test:isolated
Remove-Item Env:FLOW_CLUB_UI
$env:FLOW_BOOKS_UI="true"
npm.cmd run test:isolated
Remove-Item Env:FLOW_BOOKS_UI
$env:FLOW_E2E_PORT="3117"
$env:FLOW_E2E_BUILT="true"
npm.cmd run test:e2e -- --workers=1
```

Build with the local web process stopped. The isolated runner provisions disposable PostgreSQL clusters. The club suite writes synthetic private objects to local storage. Staged files have a 24-hour linking window. Expiry does not erase objects. A retention policy and orphan cleanup are still needed. Existing document links and records remain in place.

Local scans rely on Windows Defender returning its English clean verdict. Outside local Windows use the configured CLAMAV_URL scanner with private object access. A missing or inconclusive scan prevents linking. Production storage and scanner acceptance remain unverified.

## Local results on 13 December 2026

- All 15 migrations current in the development database. A local backup was catalog-checked before applying the additive club migration. Counts matched across 11 existing tables immediately before and after migration. No restore drill was run.
- The isolated test runner reported 86 passes, zero failed and zero skipped. PostgreSQL accounting passed 18 additional groups.
- All four club workflow groups passed against PostgreSQL and local private S3-compatible storage. Chromium and API assertions covered receipt retrieval, denial, event expenses of 17.50, 17% rounded utilization on 12.50 of 75, and a reversal restoring 4.50 outstanding. One of two competing final payments posted.
- The full isolated regression passed the seven-role access matrix, authenticated dashboards, registration, recovery, financial and worker workflows. Final transaction audit and event display edits were rechecked in the focused club suite.
- Playwright smoke tests passed 11 of 11. The accounting browser run initially stopped at repayment and a second run stopped at opening. With fixture generation separated from the browser by a request window, all six return cases passed. The original cause was not conclusively established.
- Prisma generation and validation, lint, TypeScript and production compilation passed. No external deployment or production acceptance was performed.

## Change inventory

- README.md, docs/CLUB_OPERATIONS.md, package.json, package-lock.json
- prisma/schema.prisma, prisma/migrations/20261213030000_club_operations/migration.sql
- src/app/globals.css, src/app/dashboard/dues/page.tsx
- src/app/api/budgets/route.ts, src/app/api/budgets/[id]/route.ts, src/app/api/dues/route.ts, src/app/api/evidence/route.ts, src/app/api/evidence/[id]/route.ts, src/app/api/reimbursements/route.ts, src/app/api/transactions/route.ts
- src/components/flow/Sidebar.tsx
- src/components/flow/workspace/ClubFiles.tsx, CreateWorkspaceRecord.tsx, LiveDetailWorkspace.tsx, ReimbursementsWorkspace.tsx, TransactionForm.tsx in the same directory. LiveWorkspacePage.tsx was touched and restored.
- src/server/accounting/posting.ts, src/server/club/dues.ts, src/server/club/evidence.ts, src/server/club/link-files.ts, src/server/treasury/financial-validation.ts, src/server/treasury/treasury.service.ts
- tests/support/club-workflows.mjs, tests/support/isolated-dependencies.mjs, tests/support/role-workflows.mjs, tests/support/return-workflows.mjs, tests/unit/club.test.ts
