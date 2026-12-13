# FLOW accounting acceptance - 13 December 2026

## Scope and decision

Local accounting implementation with production release **NO-GO**. The source of accounting balances is the organization's posted journal. All new monetary calculations in the posting engine and statements use integer paise or Prisma Decimal. The configured books are INR. Posting periods use UTC calendar dates.

## Before and after

The previous ledger had a unique organization and transaction pair, a positive credit sign for incoming cash and a negative debit sign for outgoing cash. It represented the source account only. Approval appended that movement. Reversals appended the opposite movement. Report totals previously classified settled transaction types and summed these movements. A transfer had no destination. Claim approval did not recognize a liability. The sponsorship receipt API directly changed the commitment totals.

The new Prisma models are ChartAccount, AccountMapping, Journal and JournalLine. Account codes, parent relationships, posting purpose, references and sequence numbers are scoped to the organization. Transactions now accept destinationId, claimId and correctsId. Treasury accounts resolve to asset accounts by their database identities. Chart accounts are classified as assets, liabilities, equity, income or expenses. Names and classifications of used accounts stay fixed. New mappings only affect future entries. Reversals use original accounts and amounts. Settlement uses the liability's original payable account.

Drafts are source transactions. Existing role rules and approval steps govern them. A journal is assembled and sealed within one database transaction. No draft journal can commit. Organization row locks serialize posting and mapping changes. Source uniqueness prevents duplicate effects. Approval, projection, journal, account changes, audit and activity event commit together. PostgreSQL guards enforce one positive side per line, distinct accounts, balanced totals, references and immutability. The legacy ledger remains a compatibility record of the single source movement. Never sum it with journal balances or rely on it for destination balances. Dashboard reporting takes its cash balance and income and expense activity from journal lines.

## Operating the books

1. Sign in through the Treasurer portal. Open Account checks in the Review section of the Treasurer menu. Use Chart of accounts to set up an INR bank, cash account or wallet. A treasury account does not itself create an opening amount.
2. Only use Post opening for a documented positive opening on an unused account. Enter the date and statement evidence. Opening equity is the credit. No automatic plugs are permitted.
3. Record a transaction and submit it for independent review. Income and sponsorship receipts debit the receiving asset and credit the appropriate income account. Expenses debit expense and credit the paying asset. Transfers debit the destination and credit the source. Active, funded budget categories are consumed by linked expenses. Use the exact category name. Allocation and commitments do not post.
4. Final claim approval debits expense and credits reimbursement payable. A payment linked to that claim clears the corresponding liability against bank. For compatibility with the older payment-first API, an unallocated payment is a separate asset until the approved claim is matched. Matching debits payable and credits that asset. Each financial effect is recorded once.
5. A sponsorship receipt now creates a transaction draft. Submit for approval before recognizing income or changing the commitment's received and pending totals.
6. Expand a journal for source links and lines. An authorized user can give a reason and reverse the entire posting. Start a correction from the reversed record and follow normal approval. The original journal remains unchanged.
7. Select an account in General ledger to see activity. Trial balance shows net balances through the chosen date. Statements show income and expenses for the selected period and financial position through the end date. Equity includes cumulative earnings. Cash is a subset of assets. The independent audit always covers all dates. Empty books are not certified.

## History and recovery

Before migration, direct counts against local flow_treasury_dev returned zero for treasury accounts, nonzero openings, transactions, ledger entries, reimbursements, transaction reversals, sponsorships, budgets and audit logs. The existing database was backed up outside the repository under %LOCALAPPDATA%/FlowTreasuryLocal/before-journals. The custom PostgreSQL archive was readable by pg_restore -l. A restore drill has not been performed.

The reviewed, transactional migration 20261213010000_journals was tested in independent PostgreSQL clusters before local application. Prisma status showed 13 migrations current. The migration maps existing treasury account identities deterministically with BANK- codes and preserves timestamps. It does not rewrite existing movements, audit records or identity data. No opening or historical financial postings were generated. Legacy sources without journals and unsupported historical balances require reconciliation. No nonempty historical database is approved for cutover. Evidence-backed historical conversion remains a separate review.

If recovery is needed, stop new writes and preserve a fresh backup. Inspect migration status and the aggregate reconciliation report. Test any restore in a separate database. Compare source IDs, audit chain and ledger counts, then use a reviewed forward correction. Do not run the old posting application against the migrated schema or replace live data.

## Initial migration 13 evidence

- Isolated PostgreSQL test runner executed 75 registered tests, all passed. This includes 11 new accounting unit tests.
- Eight additional accounting check groups passed. These include 17 fault cases on in-memory copies of real isolated database snapshots and three independent database rejection checks. They are not counted again in the 75.
- Concurrent attempts to post one transaction and reverse one original each produced one successful operation. Distinct transactions posted concurrently with consistent balances. Forced audit failure left the source, approvals, ledger and journal unchanged.
- At the statement checkpoint in the accounting fixture, opening was INR 100.10, income INR 70.25, expense INR 30.20 and net income INR 40.05. Trial balance debits and credits were each INR 170.35. Assets and equity were each INR 140.15, liabilities zero. Event, overspend and reversal checks ran after this checkpoint.
- A separate authenticated HTTP fixture verified INR 22.00 of income, INR 31.50 of expenses and a negative INR 9.50 cash balance after settlement. A rejected transaction created no movement. The generated report did not count the payment as another expense.
- The development integrity command inspected two organizations, zero posted journals, zero audit rows and zero reported discrepancies. Exit code 2 means NO DATA. These development counts do not prove historical financial accuracy.

## Repeatable checks

Run from the project directory in Windows PowerShell. Use the generated client and current build. Stop only the local FLOW worker and web server before rebuilding on Windows.

~~~powershell
npm.cmd run db:validate
npx.cmd prisma migrate status
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
.\scripts\start-local.ps1
node --env-file=.env scripts/check-local-integrity.mjs
$env:PG_BIN_DIR=(Get-ChildItem "$env:ProgramFiles/PostgreSQL/*/bin/initdb.exe" | Select-Object -First 1).DirectoryName
$env:FLOW_CHECK_REDIS="true"
$env:FLOW_ACCOUNTING_ONLY="true"
try { npm.cmd run test:isolated } finally { Remove-Item Env:FLOW_ACCOUNTING_ONLY }
$env:FLOW_BOOKS_UI="true"
try { npm.cmd run test:isolated } finally { Remove-Item Env:FLOW_BOOKS_UI }
$env:FLOW_CHECK_PORTAL_BROWSERS="true"
npm.cmd run test:isolated
~~~

## Verification decisions

| Area | Status | Evidence |
| --- | --- | --- |
| Chart and access control | PASS | Authenticated creation, parent and child accounts, remapping without changing historical balances, forbidden cross-workspace query, read-only platform totals |
| Journal and posting | PASS for tested scenarios | Sealed balanced entries, read-only lines, duplicate prevention and simultaneous posting tests |
| Workflow coverage | PARTIAL | Standard transactions, approval, reimbursement, transfers, events, sponsor receipts, budgets and correction exercised. Special cases below remain open. |
| Reconciliation | PASS on fixtures | 17 inconsistent snapshots detected and clean fixture rechecked. No live history to certify. |
| Migration | PASS locally | Local database backed up and 13 of 13 migrations current. Nonempty historical cutover remains BLOCKED pending source evidence. |
| Browser and code checks | PASS for executed cases | 11 Playwright smoke tests, authenticated mobile journal and trial views, filtered platform checks, lint, typecheck, Prisma validation and production build with 63 generated pages |
| Production readiness | BLOCKED | Historical cutover, operational rehearsal and external acceptance outstanding |

The focused HTTP test created an INR treasury account, posted a documented opening of 1250.25, checked cash and equity and verified duplicate denial. Chromium checked the populated Treasurer workspace and the organization filter in the separate platform monitor. An initial scope check returned a business conflict. The corrected API returns HTTP 403 for a mismatched workspace, verified by both accounting HTTP suites.

The final combined PostgreSQL, Garnet, local SMTP and authenticated Chromium run exited successfully. All seven dashboards passed. An earlier platform dashboard timeout was followed by an observed HTTP 429. The test waited for the normal rate-limit window and verified the successful API response and filtered report. No rate limits were disabled.

## Linked returns and repayments

Open Reports, Accounting & reconciliation, Journals. Expand the original entry. A return posts on the current date. Provide the amount, a reason and a unique statement or correction reference. Confirm money has actually moved before recording a refund, repayment or returned advance. FLOW records the officer's attestation. It does not transfer funds or verify a bank statement. Enter only a reference, never bank credentials or personal details. Retain evidence for independent review.

The POST endpoint `/api/accounting/returns` requires the active organization, CSRF protection, transaction reversal permission and recent step-up verification. Reverify through sign-in if the session has aged. Opening corrections also require reconciliation permission. Repayments also require reimbursement approval permission and an officer other than the claimant. Only audit readers see the evidence reference in the register.

| Workflow | Allowed effect | Limits |
|---|---|---|
| Partial correction | Reverse the original debit and credit by the same amount for income, expenses, vendor payments, membership collections, sponsor receipts, prizes and transfers. | Two-line entries only. Use the existing full reversal for an untouched whole correction. After any return, only the remainder is available. |
| Refund | Against an expense or vendor payment, debit the original asset and credit the original expense. Against income, membership or sponsorship, debit original income and credit the original asset. | Actual same-account refunds only. Restore the linked budget or reduce received sponsorship where applicable. No generic refund draft. |
| Returned reimbursement | Debit the bank and restore the approved payable. The original expense remains. If the payment preceded matching, undo both the clearing and payment journals together. | Full confirmed repayment only. Reopen as APPROVED and retain the payment ID in posted history and audit. To pay again create a fresh payment linked to the approved claim and obtain normal approval. |
| Opening correction | Debit original opening equity and credit the original treasury asset. | Full amount only. Excluded from operating cash movement and profit. The original opening remains on record. No automatic replacement. |
| Unused travel advance | Debit original treasury asset and credit the advance asset. | Returned principal only, up to the outstanding amount. No expense recognition. |

The register shows the currently available amount even on a filtered historical view. Statement totals follow the selected dates. The original transaction remains available at its gross amount. Use the journals for net balances. Each return has a tenant-scoped parent and immutable lines. Evidence references are unique per organization after trimming and uppercasing. The service serializes entries and sums prior returns in paise. PostgreSQL checks opposite postings and independently caps cumulative amounts, including competing full reversals. A failed transaction rolls back the counter with the journal.

### Decisions requiring review

- For withdrawn claims, partial repayments or recoveries from another party, specify who authorizes cancellation, how much remains payable and whether a receivable or expense correction is required. Returning a payment alone does not decide entitlement.
- For refunds involving fees, tax, another account, currencies or a closed sponsorship, specify gross and net allocations, applicable accounts, timing and approver.
- For travel costs, overages, write-offs and compound settlements, specify documentation, allocation by original line, treatment of excess and sign-off. Only unused principal has a defined return path.
- For unknown deposits, withdrawals and adjustments, identify ownership, counterparty, source, offsetting account, effective period and approval authority. Use a transfer only between two known owned accounts. Use the established reversal and correction process for identified posting errors. Keep ambiguous records out of automatic posting pending review.
- Confirm period controls and any additional dual authorization before production use. Historical reconstruction, replacement opening amounts on used accounts and free-form journals remain outside this change.

### Migration and test evidence

Before applying `20261213020000_journal_returns`, a local PostgreSQL archive was created in `%LOCALAPPDATA%/FlowTreasuryLocal/before-returns` and its contents list checked. No restore drill was performed. Migration 14 adds a journal kind, three nullable fields, a parent index and tenant foreign key, shape checks, a usage counter and a posting trigger. It writes no historical postings. Local Prisma status is current. The local integrity check still reports NO DATA for two organizations with zero posted journals and zero audit rows.

The isolated suite passed 83 registered tests including eight new return cases. The additional PostgreSQL script passed 18 check groups including rollback of the claim, journal and cap on a forced audit failure, competing submissions for each mode, a database-level one-paisa overrun rejection, duplicate evidence, independent authorization, unchanged original lines, restored payable, replacement payment, sponsorship, budget and transfer checks. The authenticated Chromium fixture checks both payment-first clearing and direct replacement payment repayment. It starts with INR 1250.25 opening equity. It verifies account, trial and balance sheet reconciliation after each operation. After full opening reversal the fixture has zero cash, INR 6.25 payable and INR 6.25 expense. The Treasury API rejected a Member request and unsupported standalone transaction types. Lint, typecheck, Prisma validation, production build and all 11 Playwright regression tests passed.

The final mobile Chromium run completed six return submissions and verified unsupported types were absent from the transaction form. An initial exact-label selector failed to locate the dropdown. Scoping the check to the transaction type label and its select resolved this test failure. The full isolated regression passed all seven authenticated dashboards, organization and approval checks, two-stage registration, recovery, job recovery, SMTP and document checks (the document fixture ran separately). These were local integrations only.

### Files for migration 14 and associated changes

- `prisma/schema.prisma`
- `prisma/migrations/20261213020000_journal_returns/migration.sql`
- `src/server/accounting/return-rules.ts`
- `src/server/accounting/posting.ts`
- `src/server/accounting/reports.ts`
- `src/server/reports/report-data.service.ts`
- `src/app/api/accounting/returns/route.ts`
- `src/app/api/accounting/route.ts`
- `src/app/dashboard/accounting/Books.tsx`
- `tests/unit/returns.test.ts`
- `tests/support/accounting.cjs`
- `tests/support/return-workflows.mjs`
- `tests/support/role-workflows.mjs`
- `docs/ACCOUNTING_ACCEPTANCE.md`

## Remaining limitations

- No nonempty historical conversion or historical reconstruction was performed. Unknown counterparties and unsupported movements require documented review. Raw adjustment, generic refund, travel settlement and ambiguous cash deposit or withdrawal types are blocked until rules are defined. Use transfers for movements between owned cash and bank accounts.
- The platform administrator sees organization-level counts only. Detail access requires workspace authorization. The read-only snapshot uses repeatable reads, checks SHA-256 line digests and compares bank effects against business sources. This does not independently establish bank statement accuracy or protect against a privileged database operator rewriting the entire system.
- No production load, large historical import, full backup restoration or independent audit was performed. Review legacy exports, manual event snapshots and specialized analytics before relying on them for statutory statements. Verify deployment configuration, provider integrations and staging before release.

## Initial migration 13 files

- `src/app/admin/analytics/page.tsx`
- `src/app/admin/integrity/page.tsx`
- `src/app/api/accounting/route.ts`
- `src/app/api/accounts/route.ts`
- `src/app/api/events/[id]/finance/route.ts`
- `src/app/api/platform/integrity/route.ts`
- `src/app/api/reimbursements/[id]/route.ts`
- `src/app/api/reports/dashboard/route.ts`
- `src/app/api/sponsorships/[id]/receipts/route.ts`
- `src/app/api/transactions/[id]/route.ts`
- `src/app/dashboard/accounting/books.module.css`
- `src/app/dashboard/accounting/Books.tsx`
- `src/app/dashboard/accounting/page.tsx`
- `src/app/dashboard/reports/page.tsx`
- `src/components/flow/DashboardHome.tsx`
- `src/components/flow/workspace/LiveDetailWorkspace.tsx`
- `src/components/flow/workspace/TransactionForm.tsx`
- `src/server/accounting/posting.ts`
- `src/server/accounting/reports.ts`
- `src/server/accounting/rules.ts`
- `src/server/governance/approval.service.ts`
- `src/server/reports/analytics.service.ts`
- `src/server/reports/report-data.service.ts`
- `src/server/reports/types.ts`
- `src/server/treasury/financial-validation.ts`
- `src/server/treasury/treasury.service.ts`
- `tests/support/accounting.cjs`
- `tests/support/isolated-dependencies.mjs`
- `tests/support/portal-browsers.mjs`
- `tests/support/role-workflows.mjs`
- `tests/unit/accounting.test.ts`
- `scripts/check-local-integrity.mjs`
- `prisma/schema.prisma`
- `prisma/migrations/20261213010000_journals/migration.sql`
- `docs/ACCOUNTING_ACCEPTANCE.md`
