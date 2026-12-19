# Expenses — Current Implementation

## Overview

The Expenses feature is made up of four related flows that all end up in the same `expenses` table, plus a separate usage-tracking feature shown on the same page:

| Flow | How expense rows are created | Where it is triggered |
| --- | --- | --- |
| Manual expenses | User fills the Expense form | `POST /api/expenses` |
| Recurring schedules | Background job generates one row per due occurrence | pg-boss cron job, daily |
| Invoice charges | Loading/unloading and transport charges are mirrored from an invoice | Invoice create/update repository methods |
| Purchase receipt expenses | Receipt expenses are created and allocated to received items | Purchase receipt create repository method |
| Usage logs | **No `Expense` row is created**; quantities are stored in `usage_logs` and totals are computed in the UI | Usage Logs tab on the Expenses page |

All expense pages and APIs require `accounting:write`. There is no separate read-only expense permission.

## Quick file map

| Concern | File |
| --- | --- |
| Expenses page (list, form, filters, payment actions, tabs) | `apps/web/src/features/expenses/pages/expenses-page.tsx` |
| Expenses client hooks | `apps/web/src/features/expenses/hooks/use-expenses.ts` |
| Usage logs panel and hooks | `apps/web/src/features/expenses/components/usage-logs-panel.tsx`, `apps/web/src/features/expenses/hooks/use-usage-logs.ts` |
| Schedules page and hooks | `apps/web/src/features/expense-schedules/pages/expense-schedules-page.tsx`, `apps/web/src/features/expense-schedules/hooks/use-expense-schedules.ts` |
| Page routes | `apps/web/src/routes/expenses.tsx`, `apps/web/src/routes/expense-schedules.tsx` |
| Sidebar and route guards | `apps/web/src/components/layout/app-sidebar.tsx`, `apps/web/src/lib/route-permissions.ts` |
| API routes | `apps/api/src/modules/expenses/expenses.routes.ts`, `apps/api/src/modules/expense-schedules/expense-schedules.routes.ts`, `apps/api/src/modules/usage-logs/usage-logs.routes.ts` |
| Business logic | `apps/api/src/modules/expenses/expenses.service.ts`, `apps/api/src/modules/expense-schedules/expense-schedules.service.ts`, `apps/api/src/modules/usage-logs/usage-logs.service.ts` |
| Repositories | `*.repository.ts` in each module above |
| Numbering and date helpers | `apps/api/src/modules/expenses/expense-number.ts`, `apps/api/src/modules/expense-schedules/expense-schedule-dates.ts` |
| Background job | `apps/api/src/modules/expense-schedules/expense-schedule-worker.ts` (started from `apps/api/src/server.ts`) |
| Shared types / validation | `packages/shared/src/types/expense.ts`, `packages/validators/src/schemas/expense.ts`, `packages/validators/src/schemas/expense-schedule.ts`, `packages/validators/src/schemas/usage-log.ts` |
| Database model | `apps/api/prisma/schema.prisma` (`Expense`, `ExpenseSchedule`, `ExpenseAllocation`, `UsageItem`, `UsageLog`, `AccountTransaction`) |

## Navigation and permissions

- `/expenses` → `ExpensesPage`. The sidebar entry is **Expenses**, permission `accounting:write`.
- `/expense-schedules` → `ExpenseSchedulesPage`. The sidebar entry is **Schedules**, permission `accounting:write`.
- Route guards use the same permissions via `ROUTE_PERMISSIONS` in `apps/web/src/lib/route-permissions.ts`.
- On the API, `apps/api/src/routes/index.ts` applies `readWrite('accounting:write', 'accounting:write')` to `/expenses/*`, `/expense-schedules/*`, and `/usage-logs/*`.

## Data model

### `Expense` (`expenses`)

Core fields:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `Int` | Primary key |
| `expenseNumber` | `String` | Unique, human-readable number (see Numbering) |
| `expenseDate` | `DateTime` | Date of the expense; used for list sorting/filtering and reports |
| `categoryId` | `Int` | FK to `Category` (`EXPENSE` type expected) |
| `amount` | `Decimal(12,2)` | Required |
| `paymentMode` / `accountId` / `referenceNumber` | `String?` / `Int?` / `String?` | Payment metadata; `accountId` drives the account ledger when paid |
| `fromDate` / `toDate` | `DateTime?` | Optional period; `fromDate <= toDate` is enforced |
| `remarks` | `String?` | Rich text in the UI, stored as HTML and rendered as plain text in the table |
| `isPurchaseExpense` | `Boolean`, default `false` | `true` for purchase-receipt expenses; excluded from operating expenses in sales reports |
| `isPaid` / `paidDate` | `Boolean`, default `false` / `DateTime?` | Payment state; toggled from the Expense table row action |
| `isActive` | `Boolean`, default `true` | Inactive rows stay visible in the Expenses table but are excluded from sales reports |
| `expenseScheduleId` | `Int?` | FK to `ExpenseSchedule`; one-time expenses leave this empty |
| `scheduleOccurrenceDate` | `DateTime?` | Set by the schedule generator; unique together with `expenseScheduleId` |
| `invoiceId` / `invoiceExpenseType` | `Int?` / `InvoiceExpenseType?` | Links to invoice-generated expenses; unique together |
| `supplierId` / `transportProviderId` | `Int?` | Payee for invoice-generated loading/transport expenses |
| `purchaseReceiptId` | `Int?` | Links purchase-receipt expenses back to the receipt |

Indexes/constraints:

- `@@unique([expenseScheduleId, scheduleOccurrenceDate])` prevents duplicate schedule occurrences.
- `@@unique([invoiceId, invoiceExpenseType])` prevents duplicate loading/transport expenses per invoice.
- `@@index([expenseDate, isActive, isPurchaseExpense])`, plus indexes on `invoiceId`, `supplierId`, `transportProviderId`.
- `invoice`, `supplier`, and `transportProvider` relations use `onDelete: SetNull`.

### `ExpenseSchedule` (`expense_schedules`)

Stores the recurrence rule: `title`, `categoryId`, `frequency` (`ONE_TIME`, `DAILY`, `WEEKLY`, `MONTHLY`, `CUSTOM`), optional `amount`, `startDate`, `endDate`, `intervalDays` (required for `CUSTOM`), `remarks`, `isActive`, and `lastProcessedOccurrenceDate` (the generation cursor).

### `ExpenseAllocation` (`expense_allocations`)

Links a purchase-receipt expense to a `PurchaseReceiptItem` with an allocated `amount`. Created only during purchase receipt creation; used to compute each item's landing price. Deleted when an expense is deleted.

### `UsageItem` / `UsageLog`

`UsageItem` holds a tracked item (`name`, `unit`, `unitPrice`, `frequency` = `DAILY`/`WEEKLY`/`MONTHLY`, `trackingMode` = `MORNING_EVENING`/`TOTAL`, `isActive`). `UsageLog` holds a count (`quantity`) for a `(itemId, periodStart, slot)` combination and snapshots `unitPrice` at save time. Unique: `(itemId, periodStart, slot)`. These records are independent of `Expense` and `AccountTransaction`.

### Account ledger

`AccountTransaction` rows with `referenceType = 'EXPENSE'` and `referenceId = String(expense.id)` are created only for **paid expenses with an account**. `synchronizeExpenseLedger()` in `expenses.service.ts` keeps these rows and `Account.currentBalance` in sync with an expense's payment state.

## API surface

All paths are prefixed with `/api`.

| Endpoint | Purpose | Validation |
| --- | --- | --- |
| `GET /expenses` | All expenses with category, schedule, invoice, supplier, and transport provider included; ordered by `expenseDate desc` | — |
| `GET /expenses/:id` | Single expense with the same includes | — |
| `POST /expenses` | Create manual expense | `CreateExpenseSchema` |
| `PUT /expenses/:id` | Update expense (with invoice-generated restrictions) | `UpdateExpenseSchema` |
| `DELETE /expenses/:id` | Delete expense, reversing ledger entries and deleting allocations | — |
| `GET /expense-schedules` | All schedules with category included, ordered by title | — |
| `GET /expense-schedules/:id` | Single schedule | — |
| `POST /expense-schedules` | Create schedule | `CreateExpenseScheduleSchema` |
| `PUT /expense-schedules/:id` | Update schedule | `UpdateExpenseScheduleSchema` |
| `GET /usage-logs?date=YYYY-MM-DD` | Items plus the entries relevant to that date's day/week/month periods | — |
| `POST /usage-logs/items` | Create tracked item | `CreateUsageItemSchema` |
| `PUT /usage-logs/items/:id` | Update tracked item (including `isActive`) | `UpdateUsageItemSchema` |
| `PUT /usage-logs/entries` | Upsert counts for one date | `SaveUsageEntriesSchema` |

Validation rules from `packages/validators`:

- Expense/schedule amounts: `0.01 … 9,999,999,999.99`, at most 2 decimal places; IDs must be positive integers; dates must be ISO calendar dates.
- Schedules: `title` is required; `CUSTOM` requires `intervalDays >= 1`.
- Expense `paidDate` accepts `null`.
- Usage item names/unit are trimmed and length-limited; quantity is an integer `0 … 100,000`.
- The client uses `safeParse()` on the same schemas before submitting; the API revalidates with `vValidator('json', …)`.

## Expense numbering

`apps/api/src/modules/expenses/expense-number.ts` produces numbers of the form:

```text
EXP/<financial-year>/<MM>/<5-digit sequence>
EXP/2526/12/00001
```

- Financial year code: April–December uses the current UTC year; January–March uses the previous year (`2526` for FY 2025-26).
- Month is zero-padded UTC month of the expense date.
- `allocateNextExpenseNumber()` takes a Postgres transaction-scoped advisory lock on the prefix, scans all existing numbers with that prefix, takes `max(sequence) + 1`, and pads to five digits.
- Purchase receipts use the same prefix and format helpers, but take the latest number via `findFirst({ orderBy: { expenseNumber: 'desc' } })` inside their own transaction instead of calling `allocateNextExpenseNumber()`.

## Manual expenses

### Create (`expensesService.create`)

1. Validate `fromDate <= toDate` and parse dates.
2. Determine `isPaid` (default `false`) and `paidDate` (explicit value, `null`, or now when `isPaid` is true).
3. Inside a transaction:
   - If a schedule is linked, verify the schedule exists and its `categoryId` matches the expense category.
   - Verify `accountId` exists when provided.
   - Allocate the next expense number.
   - Create the `Expense` with `isActive` defaulting to `true`.
   - Synchronize the account ledger.

### Update (`expensesService.update`)

1. Revalidate the date range.
2. Inside a transaction: `SELECT … FOR UPDATE` on the expense row, then load it.
3. If `invoiceId != null`, reject any change except `isPaid`, `paidDate`, `paymentMode`, or `accountId` with "Invoice-generated expenses must be changed through their invoice".
4. Merge `fromDate`/`toDate` with existing values and revalidate the merged range.
5. Revalidate schedule/category consistency and account existence.
6. Compute `paidDate`: forcing `isPaid: false` clears it; `isPaid: true` sets it to now unless an explicit value was supplied; otherwise keep the existing value.
7. Apply changed fields, synchronize the ledger, and return the updated row.

### Delete (`expensesService.delete`)

Inside a transaction with a row lock:

1. Reject invoice-generated expenses.
2. Synchronize the ledger with `isPaid: false` / `accountId: null` to reverse any existing transactions.
3. Delete `ExpenseAllocation` rows for the expense, then delete the expense.

### Payment/account ledger behavior

`synchronizeExpenseLedger(tx, expense)`:

- Finds all `AccountTransaction` rows with `referenceType='EXPENSE'`, `referenceId=String(expense.id)`.
- Reverses each existing transaction: increments the account balance by the negation of the stored amount and writes a reversal row.
- If the expense is paid **and** has an `accountId`, decrements that account's `currentBalance` by the expense amount and writes a negative `EXPENSE` transaction with `balanceAfter` and `transactionDate = paidDate ?? now()`.
- If an expense is unpaid or has no account, the desired net is zero, so it ends with no active ledger rows.
- The function is idempotent: if the existing ledger already matches the desired state it does nothing.

The UI toggles payment through the row action (`Mark as Paid` / `Mark as Unpaid`) by calling `PUT /expenses/:id` with only `isPaid` and `paidDate`. Expense mutations invalidate the `expenses`, `accounts`, `account`, and `account-statement` React Query caches.

## Invoice-generated expenses

`synchronizeInvoiceExpenses()` lives in `apps/api/src/modules/expenses/expenses.service.ts`. It is called from `invoices.repository.ts` in `createWithNextNumber()`, `createWithNumber()`, and `update()` — always inside the invoice transaction.

| Invoice input | Generated expense |
| --- | --- |
| `loadingAmount > 0` | One `LOADING_UNLOADING` expense, category `Labur Suplier`, payee supplier with mobile `8668024404` (created as "Vijay Labur suplier" if missing, under an advisory lock) |
| First transport row with `amount > 0` | One `TRANSPORT` expense, category `Private Transport`, payee `transportProviderId`; other transport rows are not synchronized |

For both types: `expenseDate = invoice.invoiceDate`, `amount` mirrors the invoice value, `referenceNumber = invoice.invoiceNumber`, `isPurchaseExpense = false`, `isPaid = false`, `isActive = true`, and a normal expense number is allocated. The categories must exist as active top-level `EXPENSE` categories with those exact names; otherwise synchronization throws a validation error. The migration `20261205151000_invoice_linked_expenses` seeds these categories and the loading supplier.

Synchronization semantics:

- Existing rows for `(invoiceId, invoiceExpenseType)` are updated in place; otherwise a new expense is created.
- Charges that disappear from the invoice are deactivated (`isActive: false`) **only if they are still unpaid**; paid rows are left alone.
- Every create/update/deactivate calls `synchronizeExpenseLedger()`.
- The Expenses UI treats these rows as read-only: clicking a row with `invoiceId` does nothing, the edit path is skipped, the Delete action is disabled ("Managed by invoice"), and the API rejects edits to anything other than payment fields.

Tests: `apps/api/src/modules/expenses/invoice-expenses.test.ts`.

## Purchase receipt expenses

During purchase receipt creation (`apps/api/src/modules/purchase-receipts/purchase-receipts.repository.ts`):

- Each `data.expenses[]` entry creates an expense with `purchaseReceiptId = receipt.id`, `isPurchaseExpense = true`, plus payment mode/reference/remarks as supplied.
- The total expense is allocated across received items proportional to `acceptedQty`. The last item absorbs any rounding remainder.
- Each allocation feeds the item's landing price: `landingPrice = (buyingPrice * qty + allocatedExpense) / qty` (rounded to 2 decimals).
- These expenses are not created or edited from the Expenses page and are excluded from sales-report operating expenses via `isPurchaseExpense: false`.

## Recurring expense schedules

### Setup

The Schedules page (`/expense-schedules`) creates and edits schedules with title, category, frequency, amount, start/end date, interval (for `CUSTOM`), remarks, and active flag. Active/inactive is shown as a badge. The frequency dropdown is populated from lookup group `EXPENSE_FREQUENCY`.

Services validate dates (`endDate >= startDate`) and custom intervals, and translate Prisma `P2003` FK errors to "Category not found"/"Category is required".

### Occurrence calculation

`apps/api/src/modules/expense-schedules/expense-schedule-dates.ts` works on UTC date-only values:

- `ONE_TIME`: the start date only.
- `DAILY`: every day from the start date.
- `WEEKLY`: every 7 days from the start date.
- `CUSTOM`: every `intervalDays` days from the start date.
- `MONTHLY`: same day each month, anchored to the original start day; months without that day use the last day of the month (e.g. Jan 31 → Feb 28/29 → Mar 31).
- `nextExpenseScheduleOccurrence(schedule, after)` returns the first occurrence strictly after `after` (or the start date if no cursor).
- `dateInTimeZone()` converts a timestamp to the calendar date in a configured IANA time zone.

### Generation job

`expense-schedule-worker.ts`:

- Uses pg-boss, queue `generate-expense-schedules`, cron `0 0 * * *` with `tz: env.expenseScheduleTimeZone` (env `EXPENSE_SCHEDULE_TIME_ZONE`, default `Asia/Kolkata`) and `missed: 'once'`.
- Started via `startScheduledWorkers()` in `apps/api/src/server.ts` alongside backup, product-import, and WhatsApp reminder workers.

`expenseSchedulesService.processDueSchedules(runAt)`:

1. Compute `throughDate` as today's calendar date in the configured time zone.
2. For each active schedule, loop with a per-schedule `SELECT … FOR UPDATE` lock:
   - Compute the next occurrence after `lastProcessedOccurrenceDate`.
   - Stop when there is no occurrence, the occurrence is in the future, or it is past `endDate`.
   - If `amount` is missing/non-positive, just advance `lastProcessedOccurrenceDate` and count it as skipped.
   - Otherwise allocate an expense number and create an `Expense` with `expenseDate = occurrenceDate`, `scheduleOccurrenceDate = occurrenceDate`, the schedule's category and remarks (fallback: `Generated from schedule: <title>`), `isPaid: false`, `isPurchaseExpense: false`, `isActive: true`, then advance the cursor.
3. Return `{ generated, skippedWithoutAmount }`.

Idempotency comes from the `lastProcessedOccurrenceDate` cursor plus the unique `(expenseScheduleId, scheduleOccurrenceDate)` constraint. Manually linked expenses do not set `scheduleOccurrenceDate`, so they cannot collide with generated occurrences.

Tests: `apps/api/src/modules/expense-schedules/expense-schedule-dates.test.ts`.

## Usage logs (Usage Logs tab)

Usage tracking is a separate calculation and does not create `Expense` rows or touch accounts.

- Items are defined with name, unit, fixed unit price, frequency, and tracking mode.
  - Daily + `MORNING_EVENING`: two counts per day (`MORNING`, `EVENING`).
  - Daily + `TOTAL`: one `TOTAL` count per day.
  - Weekly/monthly: one `TOTAL` count per period, editable throughout the period.
- `usagePeriodStart()` (UTC): daily = the date itself, weekly = Monday of that week, monthly = the 1st of the month.
- `GET /usage-logs?date=…` returns all items plus logs whose `periodStart` matches the day/week/month for that date.
- `PUT /usage-logs/entries` validates that each `(itemId, slot)` appears once, that the item is active, and that the slot matches the item's frequency/tracking mode, then upserts on `(itemId, periodStart, slot)` and stores a snapshot of the current `unitPrice`.
- The panel shows per-item counts, saved period totals (`quantity * unitPrice`), and a grand total for active items; inactive items are dimmed, excluded from totals, and can be reactivated.

## Frontend behavior details

### Expenses page

- Tabs: **Expenses** and **Usage logs**. The Create Expense button appears only on the Expenses tab.
- Table columns: expense #, date, category, payee (transport provider or supplier), amount, payment mode, paid badge, remarks (plain text from HTML), status badge, row actions.
- `searchKey` searches `expenseNumber`; rows are grouped by formatted month; date filters support All time, Daily, Weekly (Monday start), Monthly, Yearly, and a custom from/to range (applied client-side).
- Create/Edit sheet fields: expense date, category (with inline "Add new category" for `EXPENSE` categories), amount, schedule (combobox including "None (one-time expense)"), from/to dates, payment mode (lookup group `PAYMENT_MODE`), "Pay From Account", reference number, rich-text remarks, and Active checkbox.
- Form validation uses `CreateExpenseSchema` (also when editing) and maps the first Valibot issue per field to inline errors; server errors are shown in a banner.
- Row actions: Mark as Paid/Unpaid, and Delete (disabled for invoice-generated rows). Clicking an invoice-generated row does not open the editor.
- `purchaseReceiptId`, `isPurchaseExpense`, and `isPaid` are not exposed in the form; they are set by internal flows or row actions.

### Schedules page

- Table columns: title, category, frequency (labels from `EXPENSE_FREQUENCY` lookups), amount, status badge; search by title; Edit row action.
- The same sheet is used for create and edit; validation uses `CreateExpenseScheduleSchema`.
- No delete action; deactivate via the Active checkbox.

## Tests and migrations

Tests:

- `apps/api/src/modules/expenses/invoice-expenses.test.ts` — invoice expense creation, update, deactivation, and loading-supplier bootstrap.
- `apps/api/src/modules/expense-schedules/expense-schedule-dates.test.ts` — month-end anchoring, custom intervals, time-zone dates, and validation.

Relevant migrations:

| Migration | Adds |
| --- | --- |
| `20261114213000_add_expense_schedule_occurrences` | Schedule generation cursor and per-occurrence uniqueness |
| `20261201000000_add_expense_usage_logs` | `usage_items` and `usage_logs` tables |
| `20261202000000_add_usage_tracking_mode` | `UsageTrackingMode` on `usage_items` |
| `20261205151000_invoice_linked_expenses` | Invoice/supplier/transport links on expenses, unique per invoice type, and seed data for categories and the loading supplier |

## Current constraints worth knowing

- Expense routes and pages require `accounting:write`; users with only read/accounting-export access cannot view or edit them.
- Invoice-generated expenses are only editable for payment fields and are never deletable from the Expenses page.
- Only the first invoice transport row is mirrored into expenses.
- The loading expense supplier is hard-coded by mobile number `8668024404`; category names `Labur Suplier` and `Private Transport` are hard-coded in the service (matching the seeded data).
- Purchase receipt expenses use their own number-allocation query inside the receipt transaction rather than the shared advisory-lock allocator.
- Schedule generation only runs from the API server's pg-boss worker; it is not triggered by a request to the schedules page.
- Usage totals are computed from saved logs in the UI; there is no endpoint that creates expenses from usage counts.
