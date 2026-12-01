# KAZI SABA IMS — HAND OVER INSTRUCTIONS

**Prepared:** 27 November 2026  
**Project:** `C:\Users\HP\Desktop\kazi saba`  
**Current branch:** `main`  
**Current commit:** `d61ce18` — `on my way`  
**Handover status:** Implementation is substantial but **not complete and not ready for final acceptance**.

---

## 1. IMPORTANT SCOPE NOTICE

The user explicitly withdrew this request:

> “look in database i have deleted some data just to make the system new but there some data important that i might have deleted like finance settings restore them also help me clear the database ready for use. dont delete the super admin account”

**Do not act on that request.** No database cleanup, reset, restore, or deletion is authorized by this handover. No database mutation was performed for that withdrawn request.

The active task is to finish the system-enhancement specification below and verify it end to end.

---

## 2. DEFINITION OF DONE

Do not declare completion because pages, buttons, forms, migrations, or builds exist. A feature is complete only when:

1. The backend workflow works.
2. Backend authorization and data filtering are enforced.
3. The frontend uses the existing design system and remains responsive.
4. Historical records and existing functionality are preserved.
5. The feature passes live end-to-end acceptance with appropriate roles.
6. Relevant negative tests prove unauthorized users cannot bypass restrictions.
7. Printing produces a dedicated report with the current filters, not the whole application shell.

---

# 3. ORIGINAL USER REQUIREMENTS

## 3.1 General implementation rules

- Enhance the existing working system; do not rebuild it.
- Inspect architecture, schema, modules, permissions, workflows, and UI before changing code.
- Preserve existing functionality unless a change is explicitly requested.
- Follow the existing design system, layout, colors, typography, and responsive behavior.
- Reuse existing components and database relationships.
- Use migrations for structural database changes.
- Do not introduce dummy data or placeholder functionality.
- Implement actual working backend and frontend functionality.
- Pay particular attention to role-based visibility and financial security.
- Do not modify unrelated modules.

## 3.2 Seven-role user management and dynamic sidebar

Exactly seven roles must be assignable:

1. Super Administrator
2. Management and HR
3. Engineering Officer
4. Finance Officer
5. Chemical Store Officer
6. Procurement Officer
7. Gold Unit Officer — previously displayed as Gold Dealing Officer

Rules:

- Super Administrator is exclusive and cannot be combined with another role.
- Any combination of the other six roles is allowed.
- Enforce role restrictions in both frontend and backend.
- Generate departmental navigation from the existing Super Administrator department dropdown definitions.
- A departmental user sees Overview and only the top-level department menus corresponding to their assigned roles.
- Multi-role users must not see duplicate Leave Request or Daily Performance items.
- Every authenticated user lands on Overview after login.
- Hiding a sidebar item must never be the only security mechanism.
- Enforce route-level authorization on the backend.
- Prevent access to modules belonging to unassigned roles.
- Preserve the existing Super Administrator navigation experience.
- Persist and reload multiple roles correctly after logout, login, and refresh.

## 3.3 Employee department, employee/user separation, leave, and performance

### Departments

Employee department is required and must be one of:

- Management and HR
- Engineering
- Finance
- Chemical Store
- Procurement
- Gold Unit
- Other

Employee department is independent of system roles.

### Employee and user accounts

- All system users are employees, but not all employees are system users.
- Employee registration creates only an employee record.
- Employee registration must not create login credentials, accounts, roles, or dashboard access.
- System users are created explicitly through User Management and linked to an existing employee.
- Do not duplicate an employee when creating their user account.
- Employees without login accounts remain valid.
- Deactivating a user must not delete the employee or employment history.
- Never assign system roles automatically from employee department.

### Departmental leave

- Employees in the six recognized departments can submit their own leave.
- Management and HR is the central approval/rejection authority.
- Employees see their own status, timestamps, and reviewer comments.
- Other-department employees may have requests entered by authorized Management/HR users.
- The actual employee and authenticated submitter must be stored as different identities.
- Only Management/HR can approve or reject.
- Preserve comments and review history.

### Departmental daily performance

- Employees in the six recognized departments submit their own daily performance reports.
- Management/HR reviews across departments.
- Statuses: Pending Review, Reviewed, Returned for Revision.
- Returned reports can be corrected and resubmitted, returning to Pending Review.
- Preserve previous review comments and decisions.
- Authorized Management/HR users can enter reports for Other-department employees.
- Store employee, department, submitter, reviewer, comments, and timestamps.

### Additional departmental-representative leave requirement

A departmental system user represents their department and may register leave for other active employees in departments they are authorized to represent, including employees without login accounts.

New-request field order must be exactly:

1. Select Employee
2. Leave Type
3. Start Date
4. End Date
5. Reason
6. Submit Request

Submit label: **Request Leave**.

Additional requirements:

- Responsive, real-time employee search by name and existing identifiers.
- Clear empty state.
- Validate the selected employee ID on the backend.
- Enforce department scope on the backend.
- Do not require the selected employee to have a user account.
- Do not turn this into a self-service-only workflow.
- Management/HR remains the central approval authority.
- Departmental and HR histories show submitter, reviewer, comments, timestamps, and status.

This later requirement supplements, rather than removes, employee self-service leave.

## 3.4 Employee archiving and Past Workers

- Changing an employee to Archived must automatically place them in Past Workers.
- Do not register the employee again in Past Workers.
- Archiving is a status change, not deletion.
- Exclude archived employees from active lists where appropriate.
- Preserve archived profiles and historical employment, contract, leave, performance, and document records.
- Avoid duplicate employee records.
- Duplicate prevention must include archived employees.

## 3.5 External party contracts

Keep employee contracts and external party contracts distinct.

External contracts must support:

- Suppliers
- Contractors
- Service providers
- Consultants
- Partners
- Other external individuals or organizations

Fields and features:

- Contract title
- Unique reference
- External party name
- Contact name, phone, and email
- Category/type
- Description
- Start and end dates
- Contract value
- Terms and conditions
- Supporting documents
- Status and expiry tracking
- History
- Archive metadata and reason

Authorized Management/HR users must be able to create, view, edit, upload documents, track expiry/history, and archive external contracts.

External parties must not be forced to become employees.

## 3.6 Gold Unit elution plant

Every new elution job requires:

- Start date and time
- End date and time
- Automatically calculated total hours

Requirements:

- `Total Job Hours = end timestamp − start timestamp`.
- Support midnight, multi-day, and month-boundary jobs.
- Reject an end timestamp that is not later than the start timestamp.
- Store accurate timestamps.
- Preserve historical records where possible.
- Add a **Report** button and monthly reporting interface.
- Select month and year.
- Attribute the whole job to its start month; never count it twice.
- Show job details, responsible personnel, job count, and total hours.
- Support print/Save as PDF.

## 3.7 Engineering production

- Remove Recovery, Head Grades, and Tail Grades from the Production Report interface.
- Rename **Tons Milled** to **Estimated Ton Milled** consistently in forms, filters, tables, and reports.
- Preserve underlying data and calculations unless a field implementation requires a change.

## 3.8 Engineering maintenance

- Swap only the Status and Created table columns.
- Preserve values, sorting, filtering, functionality, and all other columns.

## 3.9 Finance dashboard charts

- Every pie-chart segment must have a visible category label or proper legend.
- Show values or percentages where applicable.
- Preserve chart design and colors.
- Keep labels readable on desktop and mobile.

## 3.10 System-wide printing

Every relevant report must:

- Have a visible Print button.
- Preserve current filters.
- Include report title, period, and company identity.
- Print a dedicated report, not the entire dashboard.
- Hide navigation, filters, buttons, pagination, and unrelated UI.
- Avoid unnecessary table/page cutoffs.
- Support browser Save as PDF.
- Preserve the original screen after printing.

Apply consistently across Finance, Engineering, Gold Unit, Management/HR, and other departments.

## 3.11 Financial visibility restrictions

### Finance Transactions

Inflows, Outflows, and Net Movement are Super-Administrator-only.

- Hide them from ordinary Finance Officers.
- Keep them fully functional for Super Administrator.
- Do not delete records or disable calculations.

### Finance Overview

Separate:

- Management-level financial information: Super Administrator only.
- Operational financial information: required by Finance Officers.

Do not hide the whole page. Preserve legitimate Finance Officer operations while protecting sensitive balances, summaries, and management indicators.

### Gold Unit Overview

Perform the same management-versus-operational separation.

### Security implementation — mandatory

These restrictions must be enforced in the frontend **and backend**. Frontend restrictions alone are insufficient.

A non-Super-Administrator must not retrieve restricted values through:

- Direct API requests
- Manipulated query parameters
- Restricted endpoints
- Frontend network responses

Use backend authorization and data filtering. Do not merely omit values from JSX after querying them.

A user with Super Administrator privileges retains full Super Administrator access.

## 3.12 Central Finance clearance

Core rule:

> Every sale and every activity involving institutional money from any department must be subject to Finance Officer clearance.

Cover, where applicable:

- Sales
- Departmental purchases
- Procurement payments
- External contractor payments
- Financial claims
- Departmental expenditure
- Other institutional-money transactions

Workflow:

1. Originating department initiates and records the transaction.
2. Transaction is submitted to Finance.
3. Authorized Finance Officer clears or rejects.
4. Decision, officer, notes, status, and history are recorded.
5. Originating department can see clearance status.
6. Actual payment, stock, or ledger effects occur only when permitted.

Rules:

- No bypass of Finance.
- Unapproved transactions are not financially cleared.
- Preserve originating department ownership.
- Prevent unauthorized and self-approval.
- Avoid duplicate ledger entries.
- Integrate with existing workflows; do not create a second sales/payment/financial system.

## 3.13 Tanzania company taxation

Research and implement company-level taxation separately from employee PAYE.

Use current official TRA requirements and Tanzanian legislation. Investigate, where applicable:

- Corporate Income Tax
- Taxable income
- Allowable and non-allowable deductions
- Adjustments and tax losses
- Withholding taxes
- VAT
- SDL and other statutory obligations
- Filing/payment periods
- Exemptions and special treatments

Calculation rules:

- CIT must use taxable income, deductions, adjustments, and losses — not gross revenue multiplied by a rate.
- Use separate bases and rates for VAT, withholding, SDL, and other categories.
- Do not combine all taxes into one percentage.
- Avoid double counting or double taxation.
- Store configurable, effective-dated rules.
- Preserve immutable historical calculation snapshots when rules change.
- Show category, period, base, rate, deductions/adjustments, amount, estimated total, and payment status.
- Distinguish estimated, assessed, and paid tax.
- Do not file returns or make payments.
- Do not claim TRA approval.
- Document sources and assumptions.
- Flag missing institution-specific configuration instead of inventing it.

Official-source defaults currently recorded in the schema/migration include:

- The Income Tax Act
- The Value Added Tax Act
- The Finance Act, 2025
- TRA Skills Development Levy guidance

These must be checked for current applicability before final acceptance.

## 3.14 Outstanding debts

- Any actual outstanding balance greater than zero must be highlighted red.
- Zero balances must not be highlighted.
- Use outstanding balance, not original transaction amount.
- Apply consistently across relevant Finance tables and detail/list pages.

## 3.15 Terminology

- Replace visible **Gold Dealing** with **Gold Unit**.
- Display the role as **Gold Unit Officer**.
- Retain internal keys such as `GOLD` and `gold_dealing_officer`.
- Update translations and persisted display values.
- Remove **Phase 7 · Gold Dealing** from Overview without replacing it with another unnecessary label.

---

# 4. NON-NEGOTIABLE SECURITY AND PRESERVATION RULES

The following original instructions remain binding:

- “Implement these restrictions in both the frontend and backend. Frontend restrictions alone are insufficient.”
- “Enforcing route-level authorization on the backend.”
- “Preventing users from accessing modules belonging to roles they have not been assigned.”
- “Ensuring that hiding a sidebar item does not become the only security mechanism.”
- “Employees can access only their own leave requests and daily performance records.”
- “Employees cannot manipulate employee IDs to access another employee's information.”
- “Only authorized Management and HR users can approve or reject leave requests.”
- “Only authorized Management and HR users can mark reports as Reviewed or return them for Revision.”
- “Only authorized users can create records on behalf of employees assigned to Other.”
- “All important actions are recorded for accountability.”
- “Existing historical records are preserved.”
- “Do not automatically create user accounts during employee registration.”
- “Do not automatically assign roles based on departments.”
- “Do not make unrelated changes. Do not compromise existing functionality. Implement the actual working workflows, not just the visual interface.”
- “These restrictions must be enforced through backend authorization and appropriate data filtering.”
- “Do not rely exclusively on hiding frontend components.”
- “Do not implement this as a self-service-only leave request system. It is a departmental administrative workflow in which authorized system users represent their respective departments.”
- “The actual employee requesting leave and the authenticated user submitting the request must be treated as two different identities.”
- “The department restriction must be enforced on the backend, not only through frontend filtering.”
- “Do not require the selected employee to have a system user account.”

Additional operational safeguards:

- Do not delete users, roles, backup records, test records, or other data without explicit approval.
- Do not run `prisma/seed-demo.ts` during verification; it purges demo-prefixed data.
- Do not run the normal seed against the live database as a reset mechanism.
- Do not edit already-applied migrations. Add a new corrective migration if necessary.
- Do not commit or push unless explicitly requested.

---

# 5. WHERE WORK STARTED

The starting point was an existing Next.js 15.5.4 / React 19 / TypeScript / Prisma / PostgreSQL system deployed against Supabase.

Architecture:

- Next.js App Router
- Server Actions with `useActionState` and `useFormStatus`
- Prisma 6.x
- Database-backed sessions plus JWT cookie
- Permission RBAC plus department gates
- Optional one-to-one `User.employee` linkage
- Serializable transactions for financial/stock workflows
- `FinanceLedgerEntry` as the single financial ledger
- `FinanceClearance` as approval metadata, not a second ledger
- Browser print/Save as PDF through `window.print()` and print CSS
- Browser DOM probes/accessibility snapshots for live verification because screenshots are unavailable

The work was organized into role/navigation, departmental workflows, employee lifecycle, engineering, finance security/clearance/tax, printing, terminology, and final acceptance.

---

# 6. CURRENT VERIFIED STATE

## 6.1 Repository and checks

At the time of this handover:

- Branch: `main`
- HEAD: `d61ce18` — `on my way`
- Working tree was clean before this document was created.
- `npm run typecheck -- --pretty false`: **passes**
- `npm test`: **39 passed, 1 failed**
- Production build after the latest changes: **not yet run**
- Production server on port 3000: **not confirmed running; last known state was stopped**
- Final live end-to-end acceptance: **not completed**

### Exact failing test

File: `tests/unit/roles.test.ts`

Test: `super administrator keeps the original permission-based navigation`

The actual Finance placeholder children now include:

```text
Sales
Office Expenses
Miner Advances
Salary Advances
Payroll
Debt Collection
Transactions
Finance Clearance
```

The expected array stops at `Transactions`.

Required immediate fix:

```ts
en.nav.clearance,
```

Add it after `en.nav.transactions` in the expected Finance children. Reconcile any later Company Tax navigation as well.

## 6.2 Database migrations

The following migrations were applied before this handover:

- `20261127120000_role_assignment_management`
- `20261127130000_departmental_employee_workflows`
- `20261127140000_link_legacy_users_to_employees`
- `20261127150000_system_enhancements`
- `20261127160000_departmental_leave_representatives`
- `20261127170000_clearance_pending_statuses`
- `20261127171000_clearance_payment_idempotency`
- `20261127172000_gold_unit_employee_labels`
- `20261127173000_clearance_backfill_corrections`

Prisma Client was regenerated successfully. `prisma/schema.sql` was synchronized with `prisma/schema.prisma`.

Do not modify the applied `20261127150000_system_enhancements` migration. Historical rejected/draft clearance corrections were made in the later `20261127173000` migration instead.

## 6.3 Completed or substantially implemented areas

### Seven-role architecture and departmental workflows

Implemented and previously verified:

- Exactly seven assignable role profiles.
- Super Administrator exclusivity.
- Multiple departmental roles.
- Role-derived sidebar navigation.
- Overview as default landing page.
- Backend department and permission gates.
- Employee department independent of user role.
- Employee/user separation and linkage.
- Departmental leave and daily performance workflows.
- Management/HR central review.
- Other-department assisted workflows.
- Backend protection against employee-ID manipulation.
- Audit records for important actions.

Key files:

- `src/lib/roles.ts`
- `src/lib/hr/access.ts`
- `src/lib/hr/departments.ts`
- `src/components/shell/nav-items.ts`
- `src/app/(app)/system/users/actions.ts`
- `src/app/(app)/management/actions.ts`
- `src/app/(app)/workflows/`

### Departmental-representative leave

Implemented and live-verified earlier.

Verified acceptance record:

```json
{
  "id": "cmwz1di050005ucakboixx4bm",
  "employeeId": "demo-emp-14",
  "departmentId": "cmwtpxs420001ucig1chw838e",
  "type": "SICK",
  "startDate": "2026-12-02T00:00:00.000Z",
  "endDate": "2026-12-03T00:00:00.000Z",
  "days": 2,
  "status": "APPROVED",
  "requestedById": "cmwyknksr000bucrgabdn19m1",
  "decidedById": "cmwtpzc9q0057ucigto1rjf8j",
  "decisionNote": "Verified departmental submission and approved by Management/HR acceptance review."
}
```

The database may have changed since that verification. Do not assume this record still exists.

Key files:

- `src/app/api/workflows/leave/employees/route.ts`
- `src/app/(app)/workflows/leave/department/page.tsx`
- `src/app/(app)/workflows/leave/department/new/page.tsx`
- `src/components/hr/leave-form.tsx`

### Employee archiving and duplicate prevention

Implemented but final live regression is outstanding.

Key behavior:

- Archive changes `ACTIVE` to `ARCHIVED`.
- Sets `archivedAt` and `archiveReason`.
- Creates an employment event.
- Terminates active employment contracts.
- Preserves employee and related records.
- Past Workers queries only archived employees.
- Archived profiles link back to Past Workers.
- Duplicate employee checks include archived employees.
- Identity normalization covers:
  - Case/whitespace-normalized names
  - Tanzania phone formats such as `0712…` and `+255712…`
  - Email
  - NIDA
  - Name plus date of birth
- PostgreSQL transaction advisory locks prevent concurrent duplicate creation/update.
- Employee updates cannot overwrite a concurrently archived employee.
- Past Workers has a filtered print report.

Key files:

- `src/app/(app)/management/actions.ts`
- `src/app/(app)/management/past-workers/page.tsx`
- `src/app/(app)/management/employees/[id]/page.tsx`
- `src/i18n/en.ts`
- `src/i18n/sw.ts`

### External contracts

Implemented but final live workflow verification is outstanding.

Key behavior:

- Separate `ExternalContract` model and pages.
- Categories: supplier, contractor, service provider, consultant, partner, other.
- Create, view, edit, documents, expiry, history, and archive.
- New contracts default to `DRAFT`.
- Positive-value contracts request Finance clearance.
- Activation requires clearance for positive-value contracts.
- Update/status/archive mutations use serializable transactions.
- Concurrent duplicate references return validation errors.
- External parties are not employees.
- List/detail print support exists.

Key files:

- `src/app/(app)/management/external-contracts/actions.ts`
- `src/app/(app)/management/external-contracts/page.tsx`
- `src/app/(app)/management/external-contracts/[id]/page.tsx`
- `src/app/(app)/management/external-contracts/new/page.tsx`
- `src/components/hr/external-contract-form.tsx`
- `src/components/hr/external-contract-controls.tsx`

### Engineering elution, production, and maintenance

Implemented and live-verified earlier.

Elution:

- Required start/end timestamps for new jobs.
- Automatic elapsed hours.
- Midnight, multi-day, and month-boundary support.
- End must be later than start.
- Tanzania local input interpreted as UTC+3 and stored as UTC.
- Monthly attribution uses start date and half-open UTC month ranges.
- Monthly report with filters, totals, and print support.

Verified acceptance record:

```json
{
  "id": "cmwz7wt5s0005ucswqkttgd5q",
  "seq": 11,
  "jobNumber": "KS-ELU-20261130-011",
  "jobDate": "2026-11-30T00:00:00.000Z",
  "startedAt": "2026-11-30T20:30:00.000Z",
  "endedAt": "2026-11-30T22:15:00.000Z",
  "totalHours": "1.75",
  "responsibleEmployeeId": "demo-emp-14",
  "machineId": "demo-mch-05",
  "customerName": "QA Monthly Elution Acceptance",
  "estimatedProduct": "125.5",
  "status": "ESTIMATED"
}
```

Verified report behavior:

- November: 11 jobs, 1.75 hours.
- Acceptance job appeared in November only.
- Machine filter: 6 rows, acceptance job excluded.
- Status filter: 5 rows, acceptance job included.
- Invalid month `2026-13`: validation error, zero rows, no print button.
- Print mode: exactly one print call with overridden `window.print`.
- Print header included company, title, month, filter, and generated timestamp.

Key files:

- `src/lib/engineering/format.ts`
- `src/components/engineering/elution-form.tsx`
- `src/app/(app)/engineering/elution/page.tsx`
- `src/app/(app)/engineering/elution/[id]/page.tsx`
- `src/app/(app)/engineering/elution/report/page.tsx`
- `tests/unit/engineering-format.test.ts`

Production and maintenance changes are implemented. Final visual regression should still be repeated after the final build.

### Finance charts

The Finance donut chart already uses labeled/value-bearing segments and was previously assessed as meeting the legend requirement. Recheck mobile readability after final changes.

### Print infrastructure

Implemented:

- `PrintReportButton`
- `ReportPrintHeader`
- `?print=1` query preservation
- Print-specific CSS
- Company identity, title, period, filters, and generated timestamp

Currently only six pages reference `PrintReportButton`:

- Finance clearance list
- Finance clearance detail
- Management Past Workers
- Management external contracts list
- Management external contract detail
- Engineering elution monthly report

System-wide print expansion is therefore incomplete.

---

# 7. UNFINISHED OR UNVERIFIED WORK

## 7.1 Central Finance clearance — incomplete integration

Implemented:

- `FinanceClearance` model
- `FinanceClearanceEvent`
- Clearance queue and detail UI
- Central decision action
- Permission and Finance department checks
- Self-approval prevention
- Serializable conditional decision update
- Audit and revalidation
- External-contract clearance requests and activation gate
- `SalePayment` pending/posted/rejected schema and idempotency field
- Historical backfills and corrections

Still incomplete:

1. `recordSalePaymentAction` in `src/app/(app)/finance/actions.ts:328` still immediately:
   - creates a payment,
   - increments `FinanceSale.paidAmount`,
   - posts a ledger entry.

   It must instead create a pending payment/request, avoid immediate financial effects, and post only after Finance clearance.

2. Overpayment validation must include pending payments.

3. Rejection must preserve the correct payment lifecycle.

4. `postClearedChemicalSale` in `src/app/(app)/finance/clearance/actions.ts:183` does not yet:
   - mark `ChemicalSale` as `POSTED`,
   - create the stock movement with correct `balanceAfter`,
   - release/resolve the stock reservation correctly.

5. Rejection does not yet mark the linked `ChemicalSale` as `REJECTED`.

6. `batchReservations` in `src/lib/chemicals/ledger.ts:30` currently counts only pending `ChemicalIssueLine` rows. It must also reserve stock for pending chemical sales.

7. Only external contracts currently call `ensureFinanceClearance` / `requireSourceClearance` in application actions. Sales, expenses, debts, salary advances, payroll, chemical sales, gold transactions, procurement orders/invoices, and contractor-related money flows still need auditing and integration.

8. Verify every source page displays clearance status/history without exposing restricted financial information.

## 7.2 Finance and Gold visibility — partial

Finance Overview and Transactions now reference `hasSuperAdminRole`, but the actual backend query/data filtering still needs a careful audit.

No Gold Overview `hasSuperAdminRole` usage was found. Gold management-versus-operational separation is not yet implemented.

Outstanding-debt styling changes are partial. Verify every relevant list/detail page uses actual outstanding balance and only highlights positive balances.

## 7.3 Company taxation — schema only

The database has:

- `CompanyTaxProfile`
- `CompanyTaxRule`
- `CompanyTaxCalculation`
- Default TRA-oriented rules in the migration

However:

- No `src/app/(app)/finance/tax/` files exist.
- No `src/lib/finance/tax.ts` exists.
- No `src/components/finance/` tax implementation exists.
- No `tests/unit/company-tax.test.ts` exists.
- No tax navigation has been integrated.
- `package.json` does not include a company-tax test.

The entire functional tax workflow remains to be implemented.

## 7.4 Printing — base infrastructure only

Only six report pages currently use the shared print button.

Print expansion is still required for relevant:

- Engineering production, maintenance, safety, and machinery reports
- Management employees, leave, performance, and summaries
- Procurement requisitions, purchase orders, and invoices
- Gold register, purchases, and sales
- Chemical stock, register, and movements
- System reports
- Finance reports where appropriate

Each must preserve filters, print all filtered rows with `?print=1`, use a dedicated header, and hide unrelated UI/pagination.

## 7.5 Terminology and final visual regression

Source and migrations were updated for Gold Unit terminology, including the persisted employee label. A final rebuilt live check is still required to prove no visible Gold Dealing wording remains.

## 7.6 Background-agent work

Five implementation scopes were launched previously, but no reliable completion notifications were available at handover. Their work must be inspected rather than assumed:

1. Company tax
2. Finance workflow clearance
3. Departmental clearance for chemicals/gold/procurement
4. Finance/Gold visibility
5. Print expansion

Known overlap risks:

- Finance-clearance and Finance-visibility work both touch Finance sale and salary-advance detail pages.
- Finance-visibility and print work both touch `src/app/(app)/system/reports/page.tsx`.

Inspect actual diffs and reconcile overlaps before continuing.

---

# 8. RECOMMENDED TAKEOVER ORDER

## Step 1 — Stabilize the current repository

1. Read this document.
2. Run `git status`.
3. Run `npm run typecheck -- --pretty false`.
4. Run `npm test`.
5. Fix the single navigation expectation in `tests/unit/roles.test.ts`.
6. Confirm all tests pass before adding more changes.

## Step 2 — Finish central Finance clearance

1. Inspect all source actions and models involving money.
2. Build an explicit source-by-source clearance matrix.
3. Implement pending payment creation without immediate `paidAmount` or ledger effects.
4. Add idempotency and pending-payment overpayment checks.
5. Implement an atomic, reusable chemical-sale posting helper.
6. Mark chemical sales posted/rejected correctly.
7. Reserve pending chemical-sale stock.
8. Integrate gold and procurement money flows.
9. Integrate expenses, debts, salary advances, payroll, and contractor/contract-related money flows.
10. Verify rejection and amount-change behavior.
11. Verify duplicate submissions cannot create duplicate ledger entries.
12. Verify unauthorized and self-approval attempts fail in backend actions.

## Step 3 — Finish financial visibility

1. Inventory every Finance and Gold metric.
2. Classify each as management-only or operational.
3. Gate backend queries before fetching restricted aggregates.
4. Ensure restricted values are absent from API/network responses.
5. Test Finance Officer, Gold Officer, multi-role departmental user, and Super Administrator.
6. Verify Inflows, Outflows, and Net Movement are absent for non-Super-Administrators.
7. Verify positive outstanding balances are red and zero balances are not.

## Step 4 — Implement company taxation

1. Recheck current official TRA sources and legislation.
2. Implement effective-dated rule selection.
3. Implement immutable calculation snapshots.
4. Implement separate CIT, VAT, WHT, and SDL bases.
5. Require institution-specific configuration where necessary.
6. Distinguish estimated, assessed, and paid status.
7. Add list/detail/history/print UI.
8. Add backend permissions and audit records.
9. Add unit tests and include them in `npm test`.
10. Do not implement filing or payment.

## Step 5 — Expand printing

1. Inventory every relevant report page.
2. Add visible print controls.
3. Preserve filters.
4. Bypass pagination for `?print=1`.
5. Print the complete filtered result set.
6. Add dedicated report headers.
7. Hide navigation, filters, buttons, pagination, and unrelated sections.
8. Test desktop, mobile, multipage tables, and browser Save as PDF.

## Step 6 — Build and live acceptance

1. Stop any server listening on port 3000 before Prisma generation, migration, or build.
2. Run `npm run db:generate` only if the client is stale.
3. Run `npm run typecheck -- --pretty false`.
4. Run `npm test`.
5. Run `npm run build`.
6. Start the production server on `http://127.0.0.1:3000`.
7. Confirm it responds.
8. Perform browser/DOM end-to-end acceptance.
9. Record failures honestly; do not mark partial work complete.

---

# 9. ACCEPTANCE CHECKLIST

## Employees and contracts

- [ ] Archive an employee; employee appears in Past Workers.
- [ ] Archived employee remains excluded from active lists.
- [ ] Archived profile retains contracts, leave, performance, documents, and history.
- [ ] Duplicate employee is rejected, including an archived duplicate.
- [ ] Existing employee contract workflow still works.
- [ ] Create external contract; it is associated with an external party, not an employee.
- [ ] External contracts are distinguishable from employee contracts.
- [ ] Edit external contract and upload a document.
- [ ] Positive-value external contract remains Draft/pending until Finance clearance.
- [ ] Cleared external contract can be activated.
- [ ] Archive external contract; metadata and history remain.

## Elution and engineering

- [ ] Job crossing midnight calculates correct hours.
- [ ] Job crossing months calculates correct hours and belongs only to its start month.
- [ ] End timestamp equal to or earlier than start is rejected.
- [ ] Monthly report shows correct jobs, personnel, job count, and total hours.
- [ ] Monthly report filters are preserved in print.
- [ ] Production no longer shows Recovery, Head Grades, or Tail Grades.
- [ ] Production consistently shows Estimated Ton Milled.
- [ ] Maintenance swaps only Status and Created.

## Finance presentation and security

- [ ] Every Finance pie segment has a clear label/value or percentage.
- [ ] Finance Officer cannot see Inflows, Outflows, or Net Movement.
- [ ] Super Administrator sees all three metrics.
- [ ] Finance Officer sees only legitimate operational Finance Overview information.
- [ ] Super Administrator retains full Finance Overview visibility.
- [ ] Gold Officer sees only legitimate operational Gold Overview information.
- [ ] Super Administrator retains full Gold Overview visibility.
- [ ] Restricted values cannot be retrieved through manipulated URLs or APIs.
- [ ] Positive outstanding balance is red.
- [ ] Zero outstanding balance is not highlighted.
- [ ] Pending/rejected payments do not incorrectly increase paid amounts or outstanding balances.

## Finance clearance

- [ ] Departmental transaction creates a pending clearance request.
- [ ] Originating department can see status/history.
- [ ] Unauthorized user cannot decide clearance.
- [ ] Requester cannot approve their own clearance.
- [ ] Clearance decision records officer, time, notes, and history.
- [ ] Cleared sale payment posts once.
- [ ] Rejected sale payment does not post.
- [ ] Duplicate payment/decision attempts do not duplicate ledger entries.
- [ ] Pending chemical sale reserves stock without movement/ledger posting.
- [ ] Cleared chemical sale posts stock movement and ledger once.
- [ ] Rejected chemical sale releases reservation and is marked rejected.
- [ ] Gold and procurement money flows cannot bypass clearance.
- [ ] Amount changes invalidate prior clearance where required.

## Taxation

- [ ] Correct period-specific rules are selected.
- [ ] CIT uses taxable income, deductions, adjustments, and losses.
- [ ] VAT, WHT, and SDL use separate bases.
- [ ] Missing institution-specific data is flagged.
- [ ] Estimated, assessed, and paid statuses are distinct.
- [ ] Historical snapshot remains unchanged after rule changes.
- [ ] Sources and assumptions are visible.
- [ ] No filing or payment occurs.

## Printing and terminology

- [ ] Every relevant report has a visible Print button.
- [ ] Filters survive into print.
- [ ] All filtered rows print, not only the current page.
- [ ] Company identity, title, period, and filters appear.
- [ ] Navigation, filters, buttons, pagination, and unrelated UI are hidden.
- [ ] Browser Save as PDF produces a clean report.
- [ ] Original screen remains unchanged after printing.
- [ ] Gold Unit replaces visible Gold Dealing.
- [ ] Gold Unit Officer replaces the visible role label.
- [ ] Phase 7 · Gold Dealing is absent from Overview.
- [ ] Internal keys and relationships remain intact.

---

# 10. OPERATIONAL NOTES

## Running and building on Windows

- Production verification URL: `http://127.0.0.1:3000`
- Stop the port-3000 server before Prisma generation, migrations, or build; Windows may lock Prisma/Next files.
- A killed background server may produce a harmless exit-127 notification.
- Locale cookie: `ks_locale`
- Browser screenshots are unavailable; use DOM probes and accessibility snapshots.
- Demo password previously used for authorized verification: `KaziSaba@2026`
- Do not run `seed-demo.ts`; it purges demo data.

## Database safety

- Do not perform the withdrawn database cleanup/reset.
- Do not delete users, roles, backups, audit history, or records without explicit approval.
- Do not use `prisma migrate reset` or the normal seed as a live reset.
- Do not edit applied migrations.
- Keep real financial, stock, tax, contractual, and compliance history intact.

## Known external warning

Supabase backup cron previously logged:

```text
Can't reach database server at aws-1-eu-west-1.pooler.supabase.com:5432
[backup] daily trigger failed (500)
```

Normal workflows previously succeeded. Monitor this during final regression, but do not destroy or overwrite backups to address it.

---

# 11. HANDOVER SUMMARY

The role/department foundation, representative leave workflow, elution reporting, production/maintenance changes, employee duplicate prevention, external contracts, and print infrastructure are substantially implemented.

The main unfinished areas are:

1. One failing navigation unit test.
2. End-to-end Finance clearance integration across all money sources.
3. Chemical-sale stock posting and reservation lifecycle.
4. Pending sale-payment lifecycle.
5. Finance/Gold backend data restrictions and debt highlighting regression.
6. The entire functional company-tax module.
7. System-wide print expansion.
8. Production build and full live acceptance.

The next agent should finish those areas in that order, preserve existing data and security rules, and report any remaining gaps honestly.
