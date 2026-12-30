# Architecture Context

## Stack

| Layer              | Technology                                 | Role                                                   |
| ------------------ | ------------------------------------------ | ------------------------------------------------------ |
| Framework          | Next.js 16 + React 19 + TypeScript         | Frontend, routing and server rendering                 |
| Backend            | Server Actions and Route Handlers          | Mutations, cron endpoints and file exports             |
| UI                 | Tailwind v4 + shadcn/ui + Lucide           | Styling, accessible components and icons               |
| Database           | PostgreSQL on Supabase (Free)              | All relational application data                        |
| ORM                | Prisma 7 + Prisma Migrate, `pg` adapter    | Schema, typed queries and migrations                   |
| Auth               | Supabase Auth                              | Email and Google sign-in; authenticator 2FA            |
| File storage       | Supabase Storage (private bucket)          | Receipts and invoices                                  |
| Validation, forms  | Zod + React Hook Form                      | Shared validation schemas and form state               |
| Charts             | Recharts (through shadcn charts)           | Dashboard and report charts                            |
| Tables             | TanStack Table (not yet added)             | Phase 8's reports, if a sortable table is needed; unit 2.6's history keeps plain rows (Question A) |
| Exchange rates     | Frankfurter v2, ECB only (behind a provider interface, unit 3.1) | Current and historical daily rates; no API key |
| Decimal arithmetic | `decimal.js` 10.6.0 (unit 3.3)             | Exact currency conversion in `lib/money/convert.ts`    |
| Scheduled jobs     | Vercel Schedules (path targets)            | Daily heartbeat, rate sync and recurring posting       |
| Notifications      | In-app; Web Push in Release 2              | Budget and significant-transaction alerts              |
| Exports            | Papa Parse, ExcelJS, react-pdf             | CSV, Excel and PDF generation                          |
| Formatting         | Native `Intl`                              | Regional date, number and currency display             |
| Testing            | Vitest + Playwright                        | Unit, end-to-end and cross-user access tests           |
| Hosting            | Vercel Hobby                               | Deployment for a personal, non-commercial project      |

Bank linking has no selected provider until a country is chosen. Email alerts are
optional and need a verified domain, which also means a sending service such as
Resend.

## System Boundaries

- `app/(auth)` — Sign-in, sign-up, check-email, forgot-password, reset-password, auth-error and
  two-factor (`/two-factor`, unit 1.4) pages, plus their Server Actions in `app/(auth)/actions.ts`.
- `app/auth/confirm` — The Route Handler for email links (sign-up confirmation and password reset),
  exchanging the default templates' PKCE `code`, or a token hash if custom templates are used (unit 1.1a).
- `app/auth/callback` — The Route Handler where Google sign-in returns (unit 1.3): exchanges the PKCE
  `code`, then goes to `safeReturnPath(next)` (or `/two-factor?next=…` with 2FA on, unit 1.4); every
  failure goes to `/sign-in?error=google`.
- `proxy.ts` — Refreshes the Supabase session on every page request (unit 1.1a), then applies the
  route rules in `lib/auth/routes.ts` (unit 1.2a): `/` goes to `/sign-in` or `/dashboard`; signed-out
  visits to any other page except the public ones go to `/sign-in?next=<page>`; signed-in visits to the
  guest pages go to the dashboard; a browser that still owes its 2FA code goes to `/two-factor` (unit
  1.4). Only `GET` and `HEAD` are redirected. Its matcher leaves out `/api/cron/*`, `_next` assets and
  image files.
- `app/(app)/<feature>` — Authenticated pages, plus each feature's Server Actions. `app/(app)/settings`
  holds the Security section (2FA on and off, unit 1.4) and its actions in `actions.ts`.
  `app/(app)/profile` holds the display name and preferred currency, saved by `updateProfile` in
  `actions.ts` (unit 1.5). `app/(app)/transactions` (unit 2.2) holds the list (`page.tsx`, with Add
  transaction in a dialog since the owner's UI change of 2026-11-30) and `[id]/` (the transaction's own
  page, with Edit in a dialog, since 2026-11-29); `next.config.ts` redirects the old `new` and `[id]/edit`
  addresses to the list and to the transaction. The `createTransaction`, `updateTransaction` and
  `deleteTransaction` actions are in `actions.ts`: creating and updating return `{ data: { id } }`, and the
  page closes its dialog and calls `router.refresh()`; deleting redirects to `/transactions?done=deleted`. Since unit 2.3 the
  form carries a category and tags; a refused category is a field error. Cache Components keep visited
  routes mounted with their state (React `<Activity>`); the forms live inside their dialogs' content, so
  each opening starts from the page's current values. The kept pages stay in the document, hidden: two forms in it never share an
  element ID (the Edit dialog's fields are `edit-transaction-*`), and status messages clear when a page is
  hidden (`components/status/status-message.tsx`).
- `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx` — The 404 and error pages (unit 1.2b),
  standalone (no sidebar) and built on `components/status-page`. Unmatched URLs answer `404`; signed-out
  visits to unknown app paths still go to sign-in first. The error pages show only the error's `digest`
  as a reference, never its message. `app/fonts.ts` holds the font definitions shared by the root layout
  and `global-error.tsx`. The in-shell versions, `app/(app)/error.tsx` and `app/(app)/not-found.tsx` (unit
  2.2), keep the sidebar: the 404 shows for `notFound()` inside app pages (a missing or another user's
  transaction), while unmatched URLs keep the standalone page. A `notFound()` inside a streamed `Suspense`
  boundary answers `200` with the 404 content and `noindex` (Next.js: the status is sent before streaming
  starts).
- `app/api/cron` — Scheduled job routes, one per job, each run by its own schedule in `vercel.json`.
  The first is `heartbeat` (unit 0.6). Each checks `CRON_SECRET` through `lib/cron`.
- `components/ui` — Generated shadcn/ui components.
- `components/layout` — App-wide pieces mounted once by the root layout (`app/layout.tsx`), on signed-in
  and auth pages alike, that belong to no feature: `ios-input-zoom-guard.tsx` (`IosInputZoomGuard`).
- `components/<feature>` — Feature-specific components.
- `lib/db` — Prisma Client and all database access. Server-only. The shared client is
  `lib/db/client.ts`, and the generated client is in `lib/db/generated/` (git-ignored). One module per
  table: `profiles.ts` (`getProfile`, `saveProfile`, unit 1.5) is the only code that touches `profiles`;
  `transactions.ts` (`getTransactionViews`, `getTransaction`, `createTransaction`, `updateTransaction`,
  `deleteTransaction`, unit 2.2) the only code that touches `transactions` and, since unit 2.3, its tag
  links in `transaction_tags`; `categories.ts` (`listCategories`, which seeds the starter set on a user's
  first read) the only code that touches `categories`; `tags.ts` (`listTagNames`, `resolveTags`,
  `deleteUnusedTags`, `listTags`) the only code that touches `tags`; `attachments.ts` (unit 2.7) the only
  code that touches `attachments`. Helpers that run inside another module's database
  transaction take its `TxClient` (`client.ts`). Unit 2.6: `history.ts` (`listHistory`) is a **read-only
  cross-table module**: one `$queryRaw` orders and pages transactions and transfer sides together and
  returns only kinds, IDs, sides and the total; the rows' views come from the owning modules
  (`getTransactionViews`, `getTransferViews`). It never writes. Phase 8's reports follow this pattern.
  Unit 3.3 added `sumHistory`: the matching incomes and expenses (fees included, transfer sides never)
  summed by type, currency and date, with the **same** filter conditions as `listHistory`
  (`transactionConditions`), for the history's totals.
- `lib/actions` — `result.ts` (unit 2.2): the data actions' shared result shape (`ActionResult`,
  `failure`) and `logActionError` (only an error's name and Prisma code). No secrets, not server-only.
- `lib/dates.ts` — `formatCalendarDate` ("27 Nov 2026", unit 2.2) and `formatDateTime` ("26 Dec 2026, 14:05" in the
  app's time zone, unit 6.2). No secrets.
- `lib/auth` — Session, ownership and 2FA checks. `server.ts` creates the per-request Supabase client
  (cookie `getAll`/`setAll`, plus `cookie-options.ts` for the `Secure` flag), `proxy-session.ts` is the proxy's refresh and session-keeping redirect,
  `session.ts` has `getCurrentClaims()`, `getSessionStatus()`, `requireUser()`, `getSignedInUser()` and
  `getTwoFactorStatus()`, and `env.ts` reads the two public Supabase
  variables; these are server-only. `errors.ts` (error codes and messages), `redirect.ts` (the email
  link's `next` allowlist and the sign-in `safeReturnPath`), `paths.ts` (the public page lists) and
  `routes.ts` (the proxy's route rules, `routeDecision`) hold no secrets and import nothing server-only,
  so they are unit-testable and shared. `redirect.ts` also builds the Google sign-in return URL
  (`oauthRedirectUrl`, unit 1.3) and the 2FA step's URL and `next` (`twoFactorPath`,
  `safeTwoFactorNext`, unit 1.4). `assurance.ts` (unit 1.4) works out the session state (`signed-out`,
  `needs-2fa`, `signed-in`) for both the proxy and `session.ts`.
- `lib/validation` — Zod schemas shared by forms (browser) and Server Actions (server), such as
  `auth.ts`, `money.ts` and `transaction.ts` (unit 2.2; the category and tag rules since unit 2.3; the
  required account since unit 2.4) and `account.ts` (unit 2.4: an account's fields, `nameMatches` for the
  typed-name delete). No secrets, and not server-only.
- `lib/accounts` — `kinds.ts` (unit 2.4): the account kinds (the `account_kind` enum's values), their
  labels and Lucide icons. No secrets, not server-only.
- `lib/categories` — `starter.ts` (unit 2.3): the starter categories (`STARTER_CATEGORIES`), the
  `CategoryView` type and `sortCategories` (alphabetical, Other last). No secrets, not server-only.
- `lib/cron` — The `CRON_SECRET` bearer check shared by every scheduled route. Server-only.
- `lib/money` — All decimal arithmetic, conversion and money formatting. Since unit 1.5 it holds
  `currencies.ts`: the supported currency codes (Frankfurter's 30, a fixed list), `DEFAULT_CURRENCY`
  (USD) and English names from `Intl.DisplayNames`. No database code, so forms share it. Unit 2.1 added
  each currency's decimal places (`CURRENCY_DECIMALS`: 0 for HUF, IDR, ISK, JPY and KRW, 2 for the rest, as
  `Intl` shows them, fixed in the app), `amount.ts` (`parseAmountInput`, string work only, and
  `isCanonicalAmount`; unit 2.4 added `parseSignedAmountInput` for opening balances) and `format.ts`
  (`formatMoney`, fixed `en-US` locale; unit 5.3 added `formatMoneyCompact` for chart axis labels only). Since unit 3.3, `convert.ts`: the only conversion arithmetic, with
  `decimal.js` (its own clone: 64 significant digits, `ROUND_HALF_UP`). `sumConverted` and `convertAmount` take
  amounts and EUR-based rates as strings, compute amount × EUR→Y ÷ EUR→X exactly, and round **once**, at the
  end, half away from zero, to the target's decimal places; never `"-0.00"`. Sums of balances still run in
  Postgres.
- `components/transactions` — The list, the transaction form and its type control, the delete dialog and
  the status line (unit 2.2); the Category and Tags fields (`category-field.tsx`, `tag-field.tsx`, unit
  2.3); the Account field with New account (`account-field.tsx`, unit 2.4); the transaction's page
  (`transaction-details.tsx`, a Server Component behind Suspense, and `transaction-details-view.tsx`, the
  client view with the Edit dialog), since the owner's UI change of 2026-11-29; Add transaction's dialog
  and the list's messages (`add-transaction.tsx`, wrapping the whole list so its state survives the
  first transaction moving the button), since 2026-11-30. Since unit 2.5 the Add dialog has three tabs,
  Expense, Income and Transfer (`type-control.tsx`): both forms stay mounted while it is open, the other
  tab's hidden, and the shared fields (Account ↔ From, Amount, Date) carry across through each form's
  `ref` handle (`entry-draft.ts`, which also holds the forms' `AccountOption` type). The list mixes
  transactions and transfers, each transfer as a sent and a received row. Since unit 2.6 the list is the
  full history, 50 rows a page, with its filters in the address (`history-filters.tsx`, the Filters
  button and sheet; `history-filter-form.tsx`, its fields; `history-pager.tsx`; `history-text.ts`): the page parses `searchParams` inside the list's
  Suspense, keeps only the user's own IDs, then calls `listHistory`. A filter replaces the address
  (`router.replace`); paging is plain links.
- `components/transfers` — Transfers (unit 2.5): the transfer form (`transfer-form.tsx`, the Add dialog's
  Transfer tab and the Edit dialog), the transfer's page (`transfer-details.tsx`, a Server Component
  behind Suspense, and `transfer-details-view.tsx`), the delete dialog (`delete-transfer.tsx`) and the
  wording (`transfer-text.ts`).
- `app/(app)/transactions/transfers` — A transfer's page (`[id]/`, under `/transactions` so the sidebar
  and the phone Back button need no change; `/transactions/transfers` alone is a 404) and the Server
  Actions (`actions.ts`: create, update, delete). Delete redirects to
  `/transactions?done=transfer-deleted`.
- `app/(app)/transactions/attachments` — Receipts (unit 2.7). `actions.ts`: `startReceiptUpload` (checks
  the session, the entry, the type, size and limit, creates a pending row and returns a signed upload URL),
  `finishReceiptUpload` (checks the stored file's real size and first bytes, then attaches it or removes
  it) and `removeReceipt`. `[id]/route.ts`, `GET /transactions/attachments/<id>`: the only way a receipt
  opens. It checks the session (a signed-out one goes to `/sign-in`, one that owes its 2FA code to
  `/two-factor`, both 303), then ownership, then answers `303` to a 60-second signed Storage URL, with
  `Cache-Control: no-store` and `Referrer-Policy: no-referrer`; a missing or another user's receipt is a
  plain `404`, and Storage refusing the link is a `502`. Files never pass through a Server Action: Vercel
  refuses request bodies over 4.5 MB, so the browser `PUT`s the file straight to Storage.
- `lib/storage` — `receipts.ts` (unit 2.7), server-only: the only code that calls Supabase Storage
  (`receiptPath`, `createUploadUrl`, `readUploaded`, `createOpenUrl`, `removeFiles`). It uses the user's
  own session (`createSupabaseServerClient()`), never a secret key, so Storage's policies check ownership a
  second time. Errors are logged by name and status only, never paths, file names, URLs or tokens.
- `lib/attachments` — `cleanup.ts` (unit 2.7), server-only: `removeLeftoverFiles(userId)` removes the
  files of detached receipts and of uploads never finished after 3 hours, then forgets their rows. It never
  throws; a failure leaves the rows for the next run. It runs in `after()` once a receipt, transaction,
  transfer or account is deleted, and when an upload starts. There is no scheduled job, because a job has
  no user session and the app has no secret key.
- `components/attachments` — The Receipts card on an entry's page (`receipts-card.tsx`), the Add dialog's
  Receipts field (`receipt-files-field.tsx`), the preview dialog (`receipt-preview-dialog.tsx`), the
  browser's upload steps (`receipt-upload.ts`: check, start, `PUT`, finish) and the wording
  (`receipt-text.ts`).
- `supabase/` — SQL and scripts for Supabase's own schemas and the backups, run by the owner, never by the
  app: `storage-receipts.sql` (the bucket's policies and their function), `row-counts.sql` (the drill's
  row counts), `backup-receipts.sh` and `restore-drill.sh` (Backups).
- `lib/history` — The history's address (`params.ts`: `historyHref`, `activeFilterCount`) and Date presets
  (`presets.ts`), unit 2.6. Pure. The address's parsing and the own-ID check are in
  `lib/validation/history.ts`. (Unit 2.5's `lib/activity/recent.ts` was removed by 2.6.)
- `components/accounts` — The Accounts page (unit 2.4): the list (`account-list.tsx`, a Server Component
  behind Suspense; `accounts-view.tsx`, the client view with its status, the add dialog and
  `router.refresh()`), the row, one link (`account-row.tsx`), the wording and the actions an account
  allows (`account-text.ts`), the add and edit dialog shared with the transaction form
  (`account-form-dialog.tsx`) and the delete dialog (`delete-account-dialog.tsx`); the account's page
  (`account-details.tsx` and `account-details-view.tsx`, with Edit, Archive, Restore and Delete), since
  the owner's UI change of 2026-11-29; View transactions opens `/transactions?account=<id>` (unit 2.6).
- `components/details` — The parts shared by an account's and a transaction's page: the definition list,
  the card and the loading skeleton (`detail-parts.tsx`).
- `components/app-shell` — The sidebar, the phone top bar, the page header with the phone Back button
  (`page-header.tsx`, `back-button.tsx`), the account area, and the browser history behind the Back button
  and the dialogs' back gesture (`navigation-history.tsx`), since the owner's UI change of 2026-12-01. See
  Navigation History below.
- `components/status` — The status pop-up and its rules (`status-message.tsx`, `StatusToast`): a message
  pops up in the lower right, hides after 6 seconds and clears when its page is hidden; `?done=` is read once and removed through the History API
  with no state of its own, which Next.js's router picks up.
- `app/(app)/accounts` — The Accounts page, the account's page (`[id]/`) and the Server Actions
  (`actions.ts`: create, update, archive or restore, delete). The actions never call the server
  `refresh()` (it would re-render a page under an open dialog); the pages call `router.refresh()`
  themselves. A
  successful delete redirects to `/accounts?done=deleted|deleted-all`.
- `components/money` — The Amount and Currency fields (`money-fields.tsx`, unit 2.1) for any form whose
  schema uses `moneyShape` from `lib/validation/money.ts`. Since unit 3.3, the converted line under an
  amount in another currency (`converted-amount.tsx`, on an account's and a transaction's page) and the
  wording of every converted figure (`conversion-text.ts`). The Accounts total is
  `components/accounts/accounts-total.tsx`, the history's totals `components/transactions/history-totals.tsx`;
  each page's Server Component reads the figures and passes plain values to its view.
- `lib/fx` — Exchange rate provider interface, Frankfurter adapter and rate lookup. Since unit 3.1:
  `provider.ts` (the `ExchangeRateProvider` interface: `latest`, `onDate`, `between`; `DailyRates`, the
  `RateString` rule, `FxProviderError` with a `kind` of `network`, `timeout`, `http`, `no-rates` or
  `invalid`, and the argument checks; pure, not server-only); `exact-json.ts` (`parseJsonExactNumbers`:
  each JSON number as an `ExactNumber` holding its source text, from `JSON.parse`'s reviver `context`);
  `frankfurter.ts` (server-only: `GET https://api.frankfurter.dev/v2/rates` with `providers=ecb`, the
  base and the other 29 codes as `quotes`, `cache: "no-store"`, `redirect: "error"`, a 10-second timeout,
  no retry, a 2 MB cap, every answer checked with Zod and grouped into publications by the publication's
  own date); `index.ts` (server-only: `getExchangeRateProvider()`, the one place that picks the
  provider). Requests hold only dates and currency codes. Since unit 3.2: `sync.ts` (`syncRates`, the daily
  sync's plan, with its provider, store and clock passed in, so it holds no server code). It catches up
  forwards from the latest stored date to today (the last 366 days first on an empty table), then backfills
  backwards, newest first, to `FX_HISTORY_START` (2025-01-01), in ranges of at most 366 days. A run makes
  at most 10 requests and starts none after 40 seconds; the first failure stops it as an `FxSyncError`
  (`provider`, `database` or `unexpected`), and the rows saved before it stay. Since unit 3.3:
  - `rates.ts` (pure): **the one place that decides which rate a figure uses** (`latestConversions`,
    `datedConversions`). The same currency needs no rate. Each leg (EUR→X, EUR→Y; EUR is 1) is the latest
    publication on or before the date, at most `MAX_FALLBACK_DAYS` (14) older; a date after today is looked
    up as today. The date shown is the publication used (the earlier leg's). Otherwise there is no rate, and
    the figure says so. Its stored-rate lookup (`RateLookup`) is passed in.
  - `conversion.ts` (pure): the figures pages show, all in the preferred currency: `convertLatest` (an
    account's balance), `convertOnDate` (a transaction at its own date), `convertBalances` (the Accounts
    total of active accounts), `convertHistoryTotals` (the history's income and expense totals, entries with
    no rate left out and counted, in all and per type since unit 5.1).
  - `index.ts` also gives `getRateLookup()`, the real lookup over `lib/db/fx-rates.ts`. Not cached.
- `lib/dashboard` (unit 5.1, pure) — `period.ts` (revision 1, 2026-12-17): the dashboard's period, a month
  (`?month=2026-11`; plain `/dashboard` is this month), a year (`?year=2025`) or All time (`?period=all`),
  checked against "today" and the user's earliest entry (anything else, or a month or year outside that span,
  means this month; 5.1's first `?period=last-month` and `?period=this-year` still work); its range (a
  current month or year runs to today, a past one is whole, All time runs from the earliest entry to today),
  the dropdowns' options, the addresses, the wording and the range label. Calendar arithmetic on
  `YYYY-MM-DD` strings only. `summary.ts`: `buildSummary`
  turns the history's sums for a period into Income, Expenses and Savings (Income − Expenses as shown,
  through `subtractAmounts`) with `convertHistoryTotals`; a type whose every entry has no rate is
  "unavailable", and so is Savings. Its rate lookup is passed in, as `lib/fx`'s. `breakdown.ts` (unit 5.2):
  the Breakdown's three charts from `sumByCategory` (Expenses and Income by category) and `listAccounts`
  (Assets by account, active accounts at the latest rate), converted with `convertGroups` and
  `convertAccountBalances`; it ranks by exact value, keeps five named slices and puts the rest, entries with
  no category and the user's own "Other" category into "Others", computes exact shares (`shareOf`) and
  percentages, and is the only place a share becomes a `number` (`chartValue`, for drawing only). `trend.ts`
  (unit 5.3): the Trends' window (`trendWindow`: a Month → the 12 months ending with it, a Year → its months,
  All time → every month from the first entry's, by year past 24 months; never before the first entry), the
  history's sums bucketed by type and month or year (`bucketSums`) and converted with `convertGroups` (each
  entry at its date's rate, one rounding per bucket, so a bucket equals that month's cards), and `buildTrend`:
  each bucket's Income, Expenses and Savings (zero with nothing; "unavailable" when every entry of a type has no
  rate), the axis's nice ticks (`niceTicks` in `lib/money/convert.ts`) and each point's height as its share of
  the top tick through `chartValue`.
- `components/dashboard` (unit 5.1) — The Dashboard page's summary: `dashboard-summary.tsx` (the Server
  Component: reads the address inside `Suspense`, the profile and `earliestEntryDate` in parallel, then
  `sumHistory` with only From and To, then `buildSummary`; per-user, never cached),
  `dashboard-summary-view.tsx` (the Month, Year and All time tabs as links, the four cards, the left-out note; no
  hooks), `period-select.tsx` (the only client file: the Month tab's month and year dropdowns and the Year tab's year dropdown, which navigates on change and
  is a `GET` form without JavaScript) and `dashboard-text.ts` (the wording). The figures are the history's own
  sums, so the two pages always agree; the only dashboard query of its own is `earliestEntryDate` in
  `lib/db/history.ts` (the user's smallest `occurred_on`). Unit 5.2 adds `dashboard-breakdown.tsx` (the
  Breakdown's Server Component in its own `Suspense`: `sumByCategory` with the summary's period and
  `listAccounts` in parallel), `breakdown-card.tsx`, `breakdown-text.ts` and `donut-chart.tsx` (client: the
  only file importing Recharts, through shadcn's chart component; it gets text and drawing numbers only).
  `dashboard-data.ts` shares the profile, the earliest entry and "today" between the two sections within one
  render (React's `cache()`, as `lib/auth/session.ts` does); nothing outlives the request. `sumByCategory`
  (`lib/db/history.ts`) uses `sumHistory`'s own conditions grouped by category too, with the category's name
  from a `LEFT JOIN` on the user's categories, so a chart's total is always its card's figure. Unit 5.3 adds
  `dashboard-trend.tsx` (the trend card's Server Component in its own `Suspense`, in the Breakdown since 2026-12-30: one `sumHistory`
  over the trend's window, no new SQL), `trend-card.tsx` (the card, the "Show as table" table, the states),
  `trend-text.ts` and `trend-chart.tsx` (client: the only file importing Recharts' area parts; text and drawing
  numbers only). `use-width.ts` is the two charts' shared size hook (they draw only while their box has a size). Unit
  6.4 adds the Budgets card, in the Breakdown beside Expenses since 2026-12-30, for any period since unit 6.5: `dashboard-budgets.tsx` (the Server Component in
  its own `Suspense`: `listBudgetPlans`, then `readBudgetMonth` or `readBudgetPeriod` in `lib/budgets/read.ts`; no new
  SQL), `budgets-card.tsx` (a month, no client code), `budgets-message-text.ts` (its sentences), and from unit 6.5
  `budgets-year-card.tsx` with `budgets-year-text.ts` (a year or All time), `budgets-outside.tsx` (the spending outside the
  budgets) and `budgets-chart.tsx` (client: the only file importing Recharts' bar parts). `chart-keys.ts` is the trend's
  and this chart's shared keyboard.
- `lib/db/fx-rates.ts` (unit 3.2) — The only code that touches `fx_rates`: `getRateCoverage(base)` and
  `saveRates(publications, source)` (`createMany` with `skipDuplicates`). No `userId`: the table has no
  owner. Unit 3.3 added two read-only lookups, each one `$queryRaw` over `unnest` and a `LATERAL … ORDER BY
  rate_date DESC LIMIT 1` that reads the primary key's index backwards: `getLatestRates(base, quotes)` and
  `getRatesOnOrBefore(base, quotes, dates, maxAgeDays)`. Rates come back as `numeric`'s text, dates through
  `to_char`, checked with Zod.
- `app/api/cron/fx-rates` (unit 3.2) — `POST`, run by the `fx-rates` schedule. It answers `200` with
  `{ inserted, requests, missingQuotes, earliest, latest, backfillComplete }`. A provider failure is
  `502 FX_PROVIDER_FAILED`, a database failure `503 DATABASE_UNAVAILABLE`, anything else
  `500 FX_SYNC_FAILED`. It logs one line per run: counts and dates, or the error's name (plus an
  `FxProviderError`'s kind and status). `maxDuration` is 60.
- `app/api/cron/recurring` (unit 4.2) — `POST`, run by the `recurring` schedule. It runs
  `lib/recurring/posting.ts` with `lib/db/recurring-rules.ts`'s `listDueRules` and `postRuleEntry`, and
  answers `200` with `{ today, rules, added, alreadyAdded, paused, failed, alerts, alertsFailed, more }` (counts only;
  failed alerts are logged by error name and leave the run a `200`, unit 6.3). Any rule
  that failed makes it `500 RECURRING_POSTING_FAILED` with the same counts (so Vercel's run history shows
  it); listing the due rules failing is `503 DATABASE_UNAVAILABLE`. One log line per run: the counts, and
  on failure the error names. Never a user ID, rule ID, amount or description. `maxDuration` is 60.
- `lib/recurring` (unit 4.1a) — Recurring rules' dates. Pure, not server-only.
  - `schedule.ts`: **the one place that works out the dates a rule falls on.** Each date is counted from
    the rule's start (the anchor), never from the previous date, so a rule on the 31st falls on the last
    day of shorter months and comes back to the 31st (Question B); a yearly rule on 29 Feb falls on 28 Feb
    in other years. `occurrence`, `nextOnOrAfter`, `upcoming`, `nextDueDate` (null once the end date or
    the limit is reached; never before today or on or before the last date added), `lastDateIfNeverPaused`,
    `describeSchedule` and `ruleStatus` (paused wins over ended).
  - `today.ts`: `APP_TIME_ZONE` (`Asia/Singapore`, Question D, until Phase 14's regional settings) and
    `todayInAppZone()`, **the only source of "today" for rules**, on the server and in the browser. Since
    unit 5.1 it is also the server's "today" for the dashboard's periods (the file stays here until Phase 14).
  - `posting.ts` (unit 4.2): `postDueEntries`, the daily run. Its store and clock are passed in (as
    `lib/fx/sync.ts`). It fixes "today" at the start, pages through due rules (100 at a time, by next date
    then ID) and posts each one date at a time until it is no longer due, so missed dates are caught up
    oldest first (4.2 Question A). Per run: at most 1,000 entries and none started after 40 seconds; the
    rest stays due for the next run. One rule's error is counted and the run goes on.
- `lib/db/recurring-rules.ts` (unit 4.1a) — The only code that touches `recurring_rules`: `listRules`,
  `getRule`, `createRule`, `updateRule`, `pauseRule`, `resumeRule`, `deleteRule` and
  `countAccountRules`. Every query filters by `userId`. "Today" is passed in by the caller. The next
  date comes only from `schedule.ts`. A refusal (account, category, the 50-rule limit, a changed start
  before today, a limit below the entries added, resuming on an archived account) is returned, never
  thrown. Deleting a rule first unlinks its entries (`unlinkRuleEntries` in `lib/db/transactions.ts`).
  Unit 4.2 adds the posting step: `listDueRules` and `postRuleEntry` (below). Unit 4.1b adds:
  - `createRuleWithFirstEntry`: Repeat in Add transaction. The rule (`posted_count` 1, `last_posted_on`
    the entry's Date, its next date after it) and the entry, linked for that date, in one database
    transaction. The entry is written by `createRuleEntry` in `lib/db/transactions.ts` with the caller's
    `TxClient`, so each table keeps its one module.
  - `pauseAccountRules` and `deleteAccountRules`, run inside `lib/db/accounts.ts`'s own database
    transactions (`archiveAccount`, `deleteAccount`).
  - `countAccountRules(userId, accountId)`, now `{ total, active }`, for the account's page and dialogs.
  `lib/db/transactions.ts`'s `getRuleLink` gives an entry's page the rule that added it, read on its own so
  the history's rows don't pay for it. Unit 4.2 adds:
  - `listDueRules(today, after, limit)`: due rules (running, not ended, next date on or before today)
    across **every** user, for the daily job only, from `recurring_rules_due_idx`. It returns only each
    rule's ID, owner and date: the one data-layer read that isn't for one signed-in user (invariant 3's
    exception).
  - `postRuleEntry(userId, ruleId, today)`: **the only way a rule's entries are added after its first.**
    One date per database transaction: the rule's row locked (`FOR UPDATE`), read again; paused, ended,
    not yet due, missing or another user's adds nothing; an archived or deleted account pauses the rule
    instead; otherwise `createScheduledEntry` (`lib/db/transactions.ts`, `ON CONFLICT DO NOTHING` on the
    unique key) adds the entry dated the schedule date, with no tags, and the rule's `posted_count`
    (only when added), `last_posted_on` and `next_due_on` (the following date, `followingDueDate`, never
    today's jump) move on. The daily job and the Recurring page's add, edit and resume (when due today,
    4.2 Question C) both use it.
- `components/recurring` (unit 4.1a) — The Recurring page (`rule-list.tsx`, a Server Component behind
  Suspense, and `rule-list-view.tsx`), a rule's page (`rule-details.tsx`, `rule-details-view.tsx`), the
  rule form (`rule-form.tsx`), the schedule fields (`schedule-fields.tsx`: Repeats, Custom, Ends and the
  preview; unit 4.1b reuses them under `repeat.` in Add transaction), the delete dialog (`delete-rule.tsx`), the Transactions
  page's Recurring button (`recurring-link.tsx`) and the wording (`recurring-text.ts`). Server Actions in
  `app/(app)/transactions/recurring/actions.ts`.
- `lib/budgets` (unit 6.1, pure) — `usage.ts`: a budget's month (`budgetMonth`: the whole calendar month of
  "today" in the app's zone, its label and days left), its state (`under` below the alert level, `nearing` from
  it up to the limit, `over` above it, all compared exactly with `percentOf`), the shown percentage (never
  "100%" short of the limit), the bar's fill (capped at 1, through `chartValue`) and the order (highest share
  first, "not available" last). `limits.ts`: `convertLimit`, one limit to a new currency at the latest rates,
  rounded once to the currency's places, never to zero (the smallest unit instead), refused at 10^12. `build.ts`:
  `buildBudgetUsages`, the month's expense sums by category (`sumByCategory`, passed in) converted with
  `convertGroups` into the preferred currency, each entry at its date's rate, so a budget's spent is the
  dashboard Expenses table's row for that category. A budget whose spending has no rate at all is "not
  available"; entries left out are counted for the note. `insights.ts` (unit 6.4): `buildBudgetMessage`, what the
  dashboard's budgets message says, as data: the headline's case (over; uncounted; nothing spent; close; within), up to
  three over budgets with their insights (the date the running total passed the limit, the biggest day, the comparison
  with last month) and up to three close ones with what is left a day (`perDayDown` in `lib/money/convert.ts`, rounded
  down). It uses the usages' own category sums, which are by date; last month's are read only when a budget is over. Unit 6.5: `limits-by-month.ts`: which limit row a
  month has (`limitIn`: the latest that began by then, unless it has ended), a month's budgets (`budgetsIn`), and what an
  edit or a delete writes (`planEdit`, `planDelete`). `total.ts`: the budgets added up (`budgetTotal`, from their own
  rounded figures) and the spending no budget covers (`outsideSpending`). `year.ts`: `buildBudgetPeriod`, each month's
  result against its own limits, converted in one `convertGroups` call; `periodVerdict`, the headline's counts;
  `periodChart`, a bar per month or year with drawing numbers through `chartValue`.
- `lib/db/budgets.ts` (unit 6.1) — The only code that touches `budgets` and, since unit 6.5, `budget_limits`:
  `listBudgetPlans` (every limit a budget has had), `listBudgets` (a month's), `getBudget`, `countBudgets`, `createBudget`, `updateBudget`, `deleteBudget`, and `convertBudgetLimits` (run inside
  `saveProfile`'s database transaction). Every query filters by `userId`. A write takes a month and never
  changes an earlier one. It locks the user's profile row (`FOR UPDATE` since unit 6.5, so one user's budget writes run one
  after another; `lockPreferredCurrency` in `lib/db/profiles.ts`, which first adds the default row if
  there is none), and a save refuses a limit in any currency but the preferred one (`currency`), so a save can't cross
  a currency change in another tab. A category that isn't the user's expense category (`category`) and a
  second budget for one category in a month (`taken`) are refused, never thrown. Adding again to a category whose budget has
  ended continues the same budget. Usage is never
  stored.
- `components/budgets` (unit 6.1) — The Budgets page (`budget-list.tsx`, a Server Component behind Suspense,
  and `budget-list-view.tsx`), a row (`budget-row.tsx`), a budget's page (`budget-details.tsx`,
  `budget-details-view.tsx`), the total (`total-budget.tsx`, also on the dashboard, unit 6.5), the form (`budget-form.tsx`), the delete dialog (`delete-budget.tsx`), the bar
  (`usage-bar.tsx`), the month's read (`lib/budgets/read.ts`, server-only; shared with the alerts since unit 6.3: `sumByCategory` for the month's expenses,
  then `buildBudgetUsages`) and the wording (`budget-text.ts`). Server Actions in `app/(app)/budgets/actions.ts`.
  Client files get text and drawing numbers only; they never import `lib/budgets/usage.ts`.
- **Preferred currency and budgets (unit 6.1, Question C):** a limit is always in the preferred currency.
  `updateProfile` (`app/(app)/profile/actions.ts`) reads the stored currency and, only when it changes, the
  latest rates (at most 14 days old, `latestConversions`), then `saveProfile` locks the profile row
  (`FOR UPDATE`), refuses if the stored currency is no longer the one the action read (`stale`), converts every
  limit (`convertBudgetLimits`: one `UPDATE … FROM unnest`, filtered by user and old currency) and saves the
  profile, all in one database transaction. No rate (`no-rate`) or a limit that would reach 10^12 (`too-large`)
  saves nothing. Alert levels don't change; transactions never do. The large-transaction amount (unit 6.3) is
  converted with the limits, by the same rule: it is worked out before the limits are written, so a refusal has
  written nothing.
- `lib/notifications` — `view.ts` (unit 6.2, pure): a stored notification's title, detail and address. `rules.ts`
  (unit 6.3, pure): when a saved entry calls for an alert. `raise.ts` (unit 6.3, server-only): `raiseAlerts`, the one
  way alerts are raised, and `alertAfterSave`, which the Server Actions await after a save.
- **Raising alerts (unit 6.3):** after an entry is saved, never inside its database transaction, so an alert can't fail
  a save; a failure is logged by name. Covered: adding or editing a transaction, Repeat's first entry, a recurring
  rule's entry added today, and the daily job (after each rule's dates; the run counts `alerts` and `alertsFailed`).
  Not transfers, their fees or deletes. A budget is checked only for an expense dated this month in the app's zone, with
  the Budgets page's own figures: `budget_nearing` and `budget_over` once each per budget and month, only `over` when
  past the limit. A large transaction is above the user's amount, in the preferred currency at its date's rate, once
  ever. No usable rate raises nothing.
- `lib/db/notifications.ts` (unit 6.2) — The only code that touches `notifications`: `listNotifications` (50 a page,
  newest first; all, unread or read), `latestNotifications` (the panel's five, unread first), `countUnread`, `markRead`, `markUnread`, `markAllRead` (up to the newest one shown) and
  `deleteNotification`. Every query filters by `userId` and leaves out deleted ones, except
  `raisedBudgetKinds` (unit 6.3), which counts them. `createNotification` (unit 6.3) writes one alert and says whether
  it was new: a duplicate (the unique keys) or a budget or transaction gone meanwhile (the foreign keys) writes nothing.
- `components/notifications`, `app/(app)/notifications` (unit 6.2) — The Notifications page (list, row with its menu,
  wording, Server Actions) and the header's bell (`notification-bell.tsx`) with its desktop panel
  (`notification-panel.tsx`), which reads the newest five each time it opens.
- **The bell's count (unit 6.2):** the app layout doesn't re-render on navigation, so the count is read again on a full
  load, on every refresh (each save), by the notification actions (`refresh()`), and by a successful delete of a
  budget, transaction, transfer or account (`refresh()` before its `redirect()`, because a redirect alone keeps the
  layout as it was). On returning to the tab, `unread-check.ts` asks `GET /api/notifications/unread-count` when the
  count is at least a minute old; an answer older than a server count is dropped.
- `app/api/notifications/unread-count` (unit 6.2) — `GET`: `{ data: { count } }` for a session that finished 2FA, else
  401; `no-store`. The proxy passes `/api/*` through, so the route's own check is the only one.
- `app/api/notifications/latest` (unit 6.2) — `GET`, under the same rules: `{ data: { items, unread, newestAt } }`,
  the panel's five, unread first, already worded; `newestAt` is the newest one's time over them all.
- `prisma/` — Prisma schema and migrations, including hand-written RLS SQL. `prisma.config.ts`
  at the project root sets the schema path, migrations path and the CLI's connection.
- `tests/unit` — Vitest unit tests. No database and no secrets.
- `tests/db` — Vitest database tests. They run on CI, against a throwaway Postgres 17 that the
  workflow builds from every migration and then discards, never against either Supabase project. Since
  unit 2.7 they can also run locally against a throwaway server from the `pgsql` folder, which must run
  in UTC (`-c timezone=UTC`): the `pg` adapter sends dates without their zone.
- `tests/e2e` — Playwright tests, run against a production build in Chromium at desktop and phone width.
- `.github/workflows/` — GitHub Actions CI: lint, type check, unit tests and build; migrations and
  database tests; Playwright. It uses no secrets, and the repository is public, so its logs are public.

### Navigation History

Owner's UI change of 2026-12-01 (`components/app-shell/navigation-history.tsx`; behavior in
`ui-context.md` → Back Button and Dialogs and the Back Gesture). Browser-only; no data, no server code.

- **Can Back go back?** `canGoBackInApp()` is true when the history entry before the current one is a
  FinTrack app page (a path under one of the navigation's sections) on the same origin. It asks the
  Navigation API (`navigation.entries()`) where the browser has it. Otherwise it reads an index that
  `NavigationHistoryTracker` (rendered once in `app/(app)/layout.tsx`, behind its own `Suspense`) writes
  into each entry's `history.state` the first time the app shows it: 0 for the first app page of the tab.
  A Next.js refresh can drop that key, so the tracker also keeps the current page's index in memory.
  `BackButton` calls `router.back()` when it is true and `router.push(parent)` when not.
- **Dialogs and Back.** `useCloseOnBack(open, onClose)` adds a history entry when a dialog opens, at the
  same address and with Next.js's own state copied (`__NA` and the page tree), so its router treats a pop
  as a return to the same page. One `popstate` listener closes only the most recently opened dialog. A
  dialog closed another way removes its entry with `history.back()`, and that pop is ignored; if the address
  changed while it was open (a delete that redirects), the entry is left, because going back would undo
  the redirect.
- **A dialog that changes its page's address** (the history's Filters sheet, 2026-12-02) passes
  `keepAddress`: `useCloseOnBack` remembers the latest address and history state, and when the dialog's
  entry is popped (Back, or its own close) the listener writes them onto the entry underneath and stops the
  event, so Next.js's router doesn't restore the old address. That needs the listener ahead of the router's,
  and Chromium runs a window's listeners in the order added even with `capture`, so
  `instrumentation-client.ts` (which runs before the router starts) calls `listenForBack()`. The entries and
  the listener are in `components/app-shell/dialog-history.ts`. A component using it reads
  `useSearchParams()`, so it re-renders as soon as the address changes.
- **Rules.** Nothing else in the app calls `history.pushState`. `useDoneParam` removes `?done=` with
  `history.replaceState(null, …)` (Next.js's router syncs it; that entry loses the tracker's index, which
  only matters on a list page, where there is no Back button). A dialog without `keepAddress` must not navigate as it closes
  (a link inside it): the `history.back()` that removes its entry could undo the navigation. That is why
  the phone's slide-over menu doesn't use the hook yet.

## Storage Model

- **Database (PostgreSQL)**: `profiles` (exists since unit 1.5), `transactions` (since unit 2.2),
  `categories`, `tags` and `transaction_tags` (since unit 2.3), `accounts` (since unit 2.4), `transfers` (since unit 2.5),
  `attachments` (since unit 2.7, metadata only), `fx_rates` (since unit 3.2, shared reference data),
  `recurring_rules` (since unit 4.1a), `budgets` (since unit 6.1), `budget_limits` (since unit 6.5), `notifications` (since unit 6.2), `goals`,
  `goal_milestones`,
  `categorization_rules`, `investments`, `investment_transactions`, `debts`,
  `debt_payments`.
- **File storage (private Supabase bucket `receipts`, unit 2.7)**: receipt files, JPEG, PNG, WebP or PDF,
  up to 5 MB each, at `<user_id>/<attachment id>.<jpg|png|webp|pdf>`. The bucket is private, with a 5 MB
  limit and those four types. `supabase/storage-receipts.sql` (run by the owner in each project's SQL
  Editor; the `storage` schema is Supabase's, so it isn't a Prisma migration) adds three policies on
  `storage.objects` for `authenticated`: select, insert and delete, each only inside the user's own folder
  (`(storage.foldername(name))[1] = auth.uid()`) and only when `private.session_meets_2fa()` is true. No
  update policy, so a stored file can't be overwritten or moved. `private.session_meets_2fa()` is a
  `security definer` function in a `private` schema that no API exposes: true at `aal2`, or when the user
  has no verified 2FA factor; it answers only about the caller. (Supabase's documented inline check reads
  `auth.mfa_factors`, which `authenticated` can't read.) These policies are the one exception to "no
  policies" (invariant 4), and they are on Supabase's own table, not the app's. Storage's S3 connection is
  on in both projects, with one access key each, for the owner's backups only.
- **Supabase `auth` schema**: Users, identities and 2FA factors. Supabase manages
  it and Prisma must not. `profiles.id` holds the auth user's ID without a database
  foreign key, and account deletion removes app data in application code.
- **`profiles` (unit 1.5):** one row per user, keyed by the auth user's ID, so `id` is its owner column
  (every other user-owned table has a separate `user_id`). Columns: `display_name` (`varchar(50)`, null
  for no name, never blank), `preferred_currency` (`char(3)`, upper case), `created_at`, `updated_at`, and
  since unit 6.3 the notification preferences: `budget_alerts` (default true), `significant_alerts` (default
  false) and `significant_amount` (`numeric(19, 4)`, null until set, always in `preferred_currency`). Checks:
  `profiles_significant_amount_range` and `profiles_significant_alerts_need_amount` (on only with an amount).
  The row is created on the first save (an `upsert`); reading a user with no row returns the defaults
  (no name, USD, budget alerts only) and writes nothing. So every way an account comes to exist (email, Google, the Supabase
  dashboard) works with no trigger on `auth.users`. Which currency codes are allowed is the app's list,
  not the database's; the table only checks the format. The account menu reads the name on every app
  page; if that read fails it falls back to the email, so the shell never errors because of it.
  Since unit 6.1 the row is also created (with the defaults) the first time a budget is saved or the profile
  is locked for a currency change (`lockPreferredCurrency`: `INSERT … ON CONFLICT DO NOTHING`, then
  `SELECT … FOR SHARE` or `FOR UPDATE`), so the lock always has a row to hold.
- **`transactions` (unit 2.2):** one income or expense per row, owned by `user_id` (no foreign key to
  `auth.users`), with `type` (the Postgres enum `transaction_type`: `income`, `expense`), `amount`
  (`numeric(19, 4)`, above 0 and below 10^12), `currency` (`char(3)`), `occurred_on` (a calendar `date`),
  `description` (`varchar(100)`, never blank), `created_at` and `updated_at`. Checks:
  `transactions_amount_range`, `transactions_currency_format`, `transactions_description_not_blank`;
  index on (`user_id`, `occurred_on` desc, `created_at` desc). Decimal places per currency are the app's
  rule. A date is written as that day's UTC midnight and read back as the UTC date, so it never shifts.
  Single-row reads and writes filter on `id` and `user_id` together, so another user's row looks missing.
  Delete is permanent, and removes its tag links (and any tag left unused). Since unit 2.3: `category_id`
  (optional), with the composite foreign key (`category_id`, `user_id`, `type`) → `categories` (`id`,
  `user_id`, `type`), `ON DELETE RESTRICT ON UPDATE RESTRICT`, so a transaction can only point at its own
  user's category of its own type; a violation (Prisma's P2003) is how the data layer refuses a category,
  with no read first. A unique (`id`, `user_id`) is the target of the tag links' foreign key; index on
  (`user_id`, `category_id`). A save with tags is one interactive database transaction (15-second limit).
  Since unit 2.4: `account_id`, **required** (`NOT NULL`, added with no backfill: the migration refuses
  to apply while any transaction exists), with the composite foreign key (`account_id`, `user_id`,
  `currency`) → `accounts` (`id`, `user_id`, `currency`), `ON DELETE RESTRICT ON UPDATE RESTRICT`, so a
  transaction can only point at its own user's account in its own currency; index on (`user_id`,
  `account_id`). With two foreign keys, a P2003 is told apart by the constraint the `pg` adapter names
  (`meta.driverAdapterError.cause.constraint.index`). Receipts arrived in unit 2.7 (`attachments`; there
  are no notes on incomes and expenses, owner's decision). Since unit
  2.5: `transfer_id` (optional), set only on a transfer's fee, with the composite foreign key
  (`transfer_id`, `user_id`) → `transfers` (`id`, `user_id`), `Restrict` both ways, a unique
  (`transfer_id`, `user_id`) (one fee per transfer) and the check `transactions_transfer_fee_is_expense`.
  A fee is an ordinary expense on the transfer's From account, "Transfer fee", no category or tags; it is
  changed and deleted only through its transfer (`updateTransaction` and `deleteTransaction` filter on
  `transfer_id IS NULL`).
- **`transfers` (unit 2.5):** money moved between two of a user's own accounts, never income or expense.
  One row, two sides: the sent side (`from_account_id`, `from_amount`, `from_currency`) and the received
  side (`to_account_id`, `to_amount`, `to_currency`), plus `occurred_on`, `note` (`varchar(100)`,
  optional, never blank), `created_at`, `updated_at`. Each side has a composite foreign key (account,
  `user_id`, currency) → `accounts` (`id`, `user_id`, `currency`), `Restrict` both ways, so a side can only
  be the user's own account in its own currency. A side's account is null once that account was deleted
  with its history; Postgres skips a composite key with a null column (`MATCH SIMPLE`), so the amount and
  currency stay for display. Checks: `transfers_accounts_differ`, `transfers_has_a_side`,
  `transfers_amounts_match` (one currency: equal amounts), `transfers_from_amount_range`,
  `transfers_to_amount_range`, `transfers_from_currency_format`, `transfers_to_currency_format`,
  `transfers_note_not_blank`. Indexes on (`user_id`, `occurred_on` desc, `created_at` desc), (`user_id`,
  `from_account_id`), (`user_id`, `to_account_id`); a unique (`id`, `user_id`) is the fee key's target. A
  save writes the transfer and its fee in one database transaction; a delete removes the fee and the row
  together. A transfer with a missing side can be deleted, not edited.
- **`accounts` (unit 2.4):** each user's own accounts: `name` (`varchar(40)`, never blank:
  `accounts_name_not_blank`), `kind` (the Postgres enum `account_kind`: `cash`, `bank`, `credit_card`,
  `e_wallet`, `other`), `currency` (`char(3)`: `accounts_currency_format`), `opening_balance`
  (`numeric(19, 4)`, signed, below 10^12 either way: `accounts_opening_balance_range`), `archived_at`
  (null while active), `deleted_at` (unit 2.5: null while live), `created_at`, `updated_at`. Names are
  unique per user ignoring case among live accounts, archived ones included (`accounts_user_id_name_key`
  on (`user_id`, `lower(name)`) `WHERE deleted_at IS NULL`, hand-added; since unit 2.5 a deleted
  account's name can be used again). A unique (`id`,
  `user_id`, `currency`) is the target of the transactions' foreign key, so a used account's currency
  can't change and a used account can't be deleted by the database. Up to 30 per user, counted in the
  same database transaction as the insert (live accounts only). **Balances are computed, never
  stored:** one `$queryRaw` with three pre-aggregated subqueries (transactions by account, transfers by
  From, transfers by To) gives opening balance + income − expenses − sent + received, every date,
  numerics cast to `text` and checked with Zod. Archiving only hides an account from new entries.
  Deleting (unit 2.5, replacing 2.4's Question E2 rule): an unused account at once; an active one with
  history (transactions or transfers) is refused; an archived one with history only with its name typed
  (checked on the server), then by the dialog's checkbox either **hidden** (`deleted_at` set; its
  transactions, transfers and fees stay and show "<name> (deleted)") or **deleted with its history**
  (its fees, its sides of transfers (set to null, or the transfer deleted when the other side is already
  gone), its transactions, the tags they leave unused, then the row). Either way no other account's
  balance changes. A deleted account is left out of every account read and write. Phase 12's account
  deletion must remove the user's receipt files (while still signed in) and `attachments` first, then fees
  and transactions, then transfers, then `accounts` (deleted ones included).
- **`categories` (unit 2.3):** each user's own categories, `type` (`transaction_type`) and `name`
  (`varchar(40)`, never blank: `categories_name_not_blank`), `created_at`, `updated_at`. Names are unique
  per user and type ignoring case through the hand-added expression index `categories_user_id_type_name_key`
  on (`user_id`, `type`, `lower(name)`), which Prisma can't express. The starter list
  (`lib/categories/starter.ts`, 14 expense and 6 income) is inserted on the user's first read of their
  categories (a write during a read, because a transaction needs a real category ID); the unique index
  makes a simultaneous second seed a no-op. Nothing changes or deletes a category until Phase 14, which
  must not re-seed a user who deleted them all.
- **`tags` (unit 2.3):** each user's own tags, `name` (`varchar(30)`, never blank: `tags_name_not_blank`)
  and `created_at`; unique per user ignoring case (`tags_user_id_name_key` on (`user_id`, `lower(name)`),
  hand-added), keeping the first spelling. A tag is created by the first save that names it and deleted
  by the save or delete that leaves it on no transaction. Names are matched in code, never with a SQL
  pattern, so `_` and `%` are plain characters.
- **`transaction_tags` (unit 2.3):** links, with their own `user_id`; primary key (`transaction_id`,
  `tag_id`); both foreign keys include `user_id` (→ `transactions` (`id`, `user_id`) and `tags` (`id`,
  `user_id`), `ON DELETE CASCADE`), so the database refuses a link between two users' rows.
- **`attachments` (unit 2.7):** a receipt's metadata; the file is in the `receipts` bucket. Owned by
  `user_id`; `transaction_id` or `transfer_id` (never both: `attachments_one_parent`), each with a composite
  foreign key including `user_id` (→ `transactions` / `transfers` (`id`, `user_id`)), `Restrict` both ways,
  so a receipt can only belong to its own user's entry. `name` (`varchar(100)`, the original file name, for
  display only, never in the path: `attachments_name_not_blank`), `content_type` (the four types:
  `attachments_content_type_allowed`), `size_bytes` (1 to 5,242,880: `attachments_size_bytes_range`),
  `uploaded_at` (null until the server has checked the stored file), `created_at`. Indexes on (`user_id`,
  `transaction_id`) and (`user_id`, `transfer_id`). RLS on, no policies. The path is worked out from
  `user_id`, `id` and the type, never stored or taken from input. Up to 5 checked receipts per entry,
  counted under a `FOR UPDATE` lock on the entry's row at start and again at finish. A fee can't have
  receipts (the data layer refuses it; its transfer can). **A file is never lost track of:** deleting a
  receipt, a transaction, a transfer or an account with its history first **detaches** the rows (both
  parents set to null, in the same database transaction), and `removeLeftoverFiles` deletes the files
  afterwards, then the rows. A detached row, or one never finished after 3 hours (the upload URL lasts 2),
  is removable; `finishAttachment` refuses a pending row older than 3 hours. A transfer whose other side
  stays keeps its receipts. Phase 12's account deletion must remove the user's Storage files while they are
  still signed in, then `attachments` before `transactions` and `transfers`; full data download must
  include the files.
- **`recurring_rules` (unit 4.1a):** each user's rules for income or expenses that repeat. Columns: `type`
  (`transaction_type`), `amount` (`numeric(19, 4)`), `currency` (`char(3)`), `account_id`, `category_id`
  (optional), `description` (`varchar(100)`); the schedule: `interval_unit` (the enum `recurring_unit`:
  `day`, `week`, `month`, `year`), `interval_count` (`smallint`, 1 to 99), `starts_on` (`date`, the anchor),
  and at most one end, `ends_on` (`date`) or `occurrence_limit` (`smallint`, 1 to 999); progress:
  `posted_count`, `last_posted_on`, `next_due_on` (null once ended) and `paused_at` (null while running);
  `created_at`, `updated_at`.
  - **Keys:** (`account_id`, `user_id`, `currency`) → `accounts` and (`category_id`, `user_id`, `type`) →
    `categories`, both `ON DELETE RESTRICT ON UPDATE RESTRICT`, as on `transactions`: a rule can only use
    its own user's account in its own currency and category of its own type, and an account with rules
    can't be deleted, nor its currency changed. A unique (`id`, `user_id`) is the target of the
    transactions' link.
  - **Checks:** `recurring_rules_amount_range`, `_currency_format`, `_description_not_blank`,
    `_interval_count_range`, `_ends_on_after_start`, `_occurrence_limit_range`, `_one_end`,
    `_posted_count_range` (never above the limit) and `_next_due_on_in_range`. RLS on, no policies.
  - **Indexes:** (`user_id`, `next_due_on`), (`user_id`, `account_id`), and the partial
    `recurring_rules_due_idx` on `next_due_on` `WHERE next_due_on IS NOT NULL AND paused_at IS NULL`
    (hand-added SQL, for 4.2's job).
  - **The link on `transactions`:** `recurring_rule_id` and `recurring_on` (the rule date an entry was
    added for), with (`recurring_rule_id`, `user_id`) → `recurring_rules` (`id`, `user_id`), `RESTRICT`
    both ways, and a unique (`recurring_rule_id`, `recurring_on`), so one date is never added twice (4.2's
    idempotency). Checks `transactions_recurring_on_present` and `transactions_recurring_not_fee` (a
    transfer's fee is never a rule's entry). Deleting a rule unlinks its entries first; they stay.
  - **Rules:** up to 50 per user, counted in the same database transaction as the insert. A new rule's
    start is today to a year ahead (Question E). The next date is stored and worked out again only when the
    schedule changes or the rule resumes; dates missed while paused are skipped, and "after N times" counts
    only entries added (Question C).
  - **Accounts with rules (unit 4.1b, Question H):** archiving an account pauses its active rules in the
    same database transaction (`archiveAccount`, which counts them itself, so a rule added in another tab
    is paused too); restoring resumes none. Every account delete that goes ahead deletes its rules, paused
    and ended ones included; their entries are unlinked first, then follow the delete's choice (kept,
    hidden with the account, or deleted with its history). A refused delete (an active account with
    history) leaves them. 4.1a's `has-rules` refusal is gone.
  - **Repeat in Add transaction (unit 4.1b, Question G):** the entry is the rule's first, saved with it in
    one database transaction and linked for its own date, so 4.2's unique key never adds that date again.
    The entry's Date is the rule's start: today to a year ahead in the app's zone; "after N times" needs
    at least 2. Tags and receipts stay with that entry.
  - **Posting (unit 4.2):** every later entry is added by `postRuleEntry`, dated its schedule date even
    when added late (a skipped run is caught up), with the rule's type, amount, currency, account,
    category and description and no tags or receipts. The unique (`recurring_rule_id`, `recurring_on`)
    is what makes a repeated or concurrent run harmless (invariant 8); the row lock only keeps
    `posted_count` right when two runs meet. A date that is already there counts as already added, and
    the rule still moves on.
- **`budget_limits` (unit 6.5):** a budget's limit from one month on. Columns: `budget_id`, `from_month` and `until_month`
  (`date`, the first of a month; a null `until_month` carries on), `limit_amount` (`numeric(19, 4)`), `currency` (`char(3)`,
  always the user's preferred currency), `alert_percent` (`smallint`), `created_at`, `updated_at`. For a month, the row with
  the latest `from_month` not after it decides.
  - **Keys:** (`budget_id`, `user_id`) → `budgets`, `ON DELETE CASCADE`. Unique (`budget_id`, `from_month`). Index on
    `user_id`.
  - **Checks:** `budget_limits_from_month_first_day`, `budget_limits_until_month_valid`,
    `budget_limits_limit_amount_range`, `budget_limits_currency_format`, `budget_limits_alert_percent_range`. RLS on, no
    policies.
- **`budgets` (unit 6.1):** each user's budgets, one per expense category. Columns: `category_id`, `category_type`
  (`transaction_type`, always `expense`), `created_at`, `updated_at`. `limit_amount`, `currency` and `alert_percent` are
  unused and nullable since unit 6.5, kept only for the version deployed before it; a later migration drops them.
  - **Keys:** (`category_id`, `user_id`, `category_type`) → `categories` (`id`, `user_id`, `type`),
    `RESTRICT` both ways, so a budget can only use its own user's expense category. Unique (`user_id`,
    `category_id`): one budget per category (Question B). Unique (`id`, `user_id`) for later units' links.
  - **Checks:** `budgets_category_type_expense`, `budgets_limit_amount_range` (above 0, below 10^12),
    `budgets_currency_format`, `budgets_alert_percent_range`. RLS on, no policies.
  - **Rules:** monthly only (Question A), no rollover (Question F). Usage is worked out on every read from the
    history and never stored. Changing the preferred currency converts every limit in the same database
    transaction as the profile (see System Boundaries). Deleting a budget leaves every transaction as it was.
- **`notifications` (unit 6.2):** alerts, as the facts were when each was raised; the words are made when shown. Columns:
  `kind` (the enum `notification_kind`: `budget_nearing`, `budget_over`, `significant_transaction`), `budget_id` or
  `transaction_id`, `subject` (`varchar(100)`), `amount`, `currency`, `limit_amount` and `budget_month` (budget alerts
  only), `transaction_type` (transactions only), `read_at`, `deleted_at`, `created_at`.
  - **Keys:** (`budget_id`, `user_id`) → `budgets` and (`transaction_id`, `user_id`) → `transactions`, `ON DELETE
    CASCADE ON UPDATE RESTRICT`: an alert is only about its own user's row and goes with it (Question C).
  - **Checks:** `notifications_kind_fields` (each kind has exactly its own fields), `notifications_subject_not_blank`,
    `notifications_amount_positive`, `notifications_limit_amount_range`, `notifications_currency_format`,
    `notifications_budget_month_first_day`. RLS on, no policies. The partial index `notifications_unread_idx` serves
    the bell's count.
  - **Once each (unit 6.3):** unique (`user_id`, `budget_id`, `kind`, `budget_month`) and (`user_id`,
    `transaction_id`, `kind`), so two saves or two job runs at once give one alert. They also serve the cascades.
  - **Rules:** only `read_at` and `deleted_at` change. A user's delete sets `deleted_at`, which hides the row
    everywhere but keeps it, so the same alert is never raised again.
- **`fx_rates` (unit 3.2):** shared reference data with no owner and no `user_id`. These are the European
  Central Bank's daily reference rates, "1 `base` = `rate` `quote`", EUR-based only.
  - **Columns:** `base` and `quote` (`char(3)`), `rate_date` (`date`, the publication's own date), `rate`
    (`numeric(28, 10)`, the provider's exact digits), `source` (`varchar(40)`, `frankfurter-ecb`) and
    `created_at`.
  - **Key:** the primary key is the natural key (`base`, `quote`, `rate_date`), with no UUID `id`. That
    order serves 3.3's lookup of "the latest rate on or before a date".
  - **Checks:** `fx_rates_rate_positive`, `fx_rates_base_format`, `fx_rates_quote_format`,
    `fx_rates_quote_differs`, `fx_rates_source_not_blank`. RLS is on, with no policies.
  - **Writes:** only the daily sync writes to it, through `lib/db/fx-rates.ts`, and it only inserts
    (`ON CONFLICT DO NOTHING`). A stored rate is never changed or deleted.
  - **What it holds:** rows only for days the ECB published, so none for weekends, holidays or a missing
    quote. History starts at 2025-01-01 (owner's decision, 3.2 Question A); the first row is 2024-12-31,
    the publication before that holiday. Entries dated earlier have no rate.
  - **Size:** about 7,400 rows a year. Development held 14,384 rows in 1.7 MB on 2026-12-09.
  - The restore drill's check 5.3 skips it (no `user_id`), and `supabase/row-counts.sql` lists it with every
    other table.

### Environments

- **Development:** a free Supabase project for `migrate dev` and test data, configured in
  `.env.local`.
- **Production:** a separate free Supabase project holding real data, configured in Vercel. It
  receives schema changes only through `migrate deploy`.

Both projects are in `ap-southeast-2` (Sydney), confirmed in unit 0.3. Vercel's functions run in
`syd1`, the same region (unit 0.6).

### Connection Strings

Each project has two connection strings, both for the dedicated `prisma` role
(`prisma.<project-ref>`):

| Variable       | Supabase pooler            | Used by                                          |
| -------------- | -------------------------- | ------------------------------------------------ |
| `DATABASE_URL` | Transaction, port 6543, with `?pgbouncer=true` | The app at runtime, through `lib/db/client.ts` |
| `DIRECT_URL`   | Session, port 5432         | The Prisma CLI and migrations, through `prisma.config.ts` |

- The direct connection is IPv6-only on the free plan, so migrations use the session pooler.
- `.env.local` holds the development strings only. `.env.example` documents the shape.
- Production strings live only in Vercel and the owner's password manager, never in a file in
  the project folder. A production CLI command gets `DIRECT_URL` from the shell for that one
  command; `prisma.config.ts` loads env files with `@next/env`, which never overrides a variable
  already set in the shell. The CLI output shows only the shared regional pooler host, so check
  that the pasted string's user is `prisma.<prod-ref>` before running it.

### Production Migrations

The owner applies migrations to production from their own terminal, in the project folder. Only
`migrate status` and `migrate deploy` ever run against production; never `migrate dev`, `migrate reset`
or `db push`.

0. Take a backup first, with the routine and checks in Backups below. Don't continue unless both "ok"
   lines appear and the checks pass.
1. Check that the production session string's user is `prisma.<prod-ref>`. Backups (step 0) use the
   `postgres.<prod-ref>` string, but migrations must not. Running `migrate deploy` as `postgres` makes
   `postgres` own the new tables; that happened to `_prisma_migrations` in unit 0.4. Keep the two strings
   clearly named in the password manager.
2. Set `DIRECT_URL` for one command at a time, using the syntax of the shell in use. In Git Bash (the
   owner's usual terminal), read the string at a hidden prompt so it never enters shell history:

   ```bash
   read -rsp 'Production DIRECT_URL: ' PROD_URL; echo
   DIRECT_URL="$PROD_URL" npx prisma migrate status
   DIRECT_URL="$PROD_URL" npx prisma migrate deploy
   unset PROD_URL
   ```

   In PowerShell, `$env:DIRECT_URL = "<string>"; npx prisma migrate status; Remove-Item Env:DIRECT_URL`
   works, but the string is saved to PowerShell's history file (`ConsoleHost_history.txt`), so remove
   that line afterwards. PowerShell syntax fails in Git Bash: the assignment errors out, `DIRECT_URL` is
   never set, and the command silently runs against development from `.env.local`.
3. Run `migrate deploy` only if `migrate status` lists exactly the expected unapplied migrations. If
   `status` reports "up to date" when a new migration exists, the command reached development: stop.
4. Run the check query below in the production SQL Editor (read-only), then Security Advisor.

**Check query** (from unit 1.5; read-only):

```sql
select c.relname as table, pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity as rls, c.relforcerowsecurity as forced,
       (select string_agg(distinct grantee, ', ') from information_schema.role_table_grants g
         where g.table_schema = 'public' and g.table_name = c.relname) as grantees,
       (select count(*) from pg_policies p
         where p.schemaname = 'public' and p.tablename = c.relname) as policies,
       (select string_agg(conname, ', ' order by conname) from pg_constraint k
         where k.conrelid = c.oid) as constraints
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
order by 1;
```

Expected for every row: owner `prisma`, `rls` true, `forced` false, grantees `prisma` only, 0 policies,
and each table's constraints as its unit's spec lists them. A table owned by `postgres`, or with other
grantees, means the migration ran with the wrong string: stop and tell the agent (the fix is the one used
for `_prisma_migrations` in unit 0.4). Security Advisor should show only the expected Info "RLS enabled,
but no policies exist" on each table and the known leaked-password Warning.

### Backups

Supabase Free has no automatic backups (Supabase docs, checked 2026-11-16, and the production dashboard:
"Free Plan does not include project backups"). The owner runs this routine by hand, from Git Bash
(unit 0.7). It needs no Docker: `pg_dump`, `pg_restore` and `psql` 17.6 are in `C:\Users\ramos\pgsql\bin`,
and `gpg` ships with Git Bash. That folder also has the server (`postgres`, `initdb`, `pg_ctl`, 17.6;
unit 0.7 recorded client tools only, corrected in unit 2.7), which the restore drill uses. The receipt
routine also needs `rclone` (installed with `winget install Rclone.Rclone`, unit 2.7). Both projects run Postgres 17.11; the client's major version must not be
older than the server's.

**When:**

- on the 1st of every month;
- just before every production `migrate deploy` (step 0 above).

**Retention:** keep the last 12 monthly backups. Delete a pre-migration backup once the next monthly one has
passed its checks.

**Where:** `C:\Users\ramos\Documents\FinTrack-backups`, outside the project folder. There's no second
copy (owner's decisions of 2026-11-15 and 2026-12-03): losing this computer loses the backups. `.gitignore` ignores
`fintrack-backup-*` as a second guard.

**What each backup holds** (two files, made with the `postgres` role over the session pooler, user
`postgres.<prod-ref>`):

| File | Contents |
| --- | --- |
| `fintrack-backup-prod-<YYYY-MM-DD-HHMM>-public.dump.gpg` | The `public` schema, structure and data, in custom format: every app table, `_prisma_migrations` and RLS settings. No owners or grants (`--no-owner --no-privileges`), so a restore is owned by whoever runs it, the `prisma` role. |
| `fintrack-backup-prod-<YYYY-MM-DD-HHMM>-auth.sql.gpg` | `auth` rows only: users, identities and 2FA factors. Supabase owns the tables, so only rows are kept. Without this file, restored data would belong to user IDs that no longer exist. |

Database dumps never include Storage files, so the receipts have their own routine (unit 2.7), run straight
after this one in the same shell. It adds a third part:

| Folder | Contents |
| --- | --- |
| `fintrack-backup-prod-<YYYY-MM-DD-HHMM>-receipts/` | Every file in the `receipts` bucket at its own path, `<user_id>/<id>.<ext>.gpg`, each encrypted on its own. Kept and deleted with its two database files. |

**The routine:**

```bash
set -o pipefail
read -rsp 'Production postgres session string: ' PROD_URL; echo
export PGSSLMODE=require
DIR="$HOME/Documents/FinTrack-backups"; mkdir -p "$DIR"
STAMP=$(date +%Y-%m-%d-%H%M)
PUB="$DIR/fintrack-backup-prod-$STAMP-public.dump.gpg"
AUTH="$DIR/fintrack-backup-prod-$STAMP-auth.sql.gpg"

pg_dump "$PROD_URL" --format=custom --schema=public --no-owner --no-privileges \
  | gpg --symmetric --cipher-algo AES256 --output "$PUB" \
  && echo "public: ok" || { rm -f "$PUB"; echo "public: FAILED"; }

pg_dump "$PROD_URL" --format=plain --data-only --schema=auth \
  | gpg --symmetric --cipher-algo AES256 --output "$AUTH" \
  && echo "auth: ok" || { rm -f "$AUTH"; echo "auth: FAILED"; }

unset PROD_URL PGSSLMODE; set +o pipefail
```

- Check the pasted string's user is `postgres.<prod-ref>` before pressing Enter.
- `gpg` asks for the backup passphrase, which is in the password manager. `gpg-agent` remembers it for the
  second file. If no prompt appears, add `--pinentry-mode loopback` after `gpg` so it asks in the terminal.
- `pipefail` makes a failed `pg_dump` count as a failure. The failed file is deleted, because `gpg` still
  writes a small, useless one. That was seen in the rehearsal.
- If the `auth` dump reports "permission denied" on a table, record the table and leave it out with
  `--exclude-table=auth.<table>`. Revisit in Phase 1, and don't change grants.

**Checks after every backup** (in the same shell, so `$PUB`, `$AUTH` and `$DIR` are still set):

```bash
ls -l "$DIR"/fintrack-backup-prod-$STAMP-*
gpg --decrypt "$PUB" | pg_restore --list | grep -E "TABLE|ROW SECURITY"
gpg --decrypt "$PUB" | pg_restore --data-only --table=_prisma_migrations --file=- | grep -c "^[0-9a-f]\{8\}-"
gpg --decrypt "$AUTH" | head -n 5
```

Expected results:

1. Both files exist; the public file is at least about 1 KB.
2. The list shows `_prisma_migrations` with its `TABLE`, `TABLE DATA` and `ROW SECURITY` entries, and
   later every application table.
3. The count equals the number of applied migrations in production's `migrate status`.
4. The auth file starts with a `-- PostgreSQL database dump` header (its second line; the first is `--`).

**The receipt routine** (unit 2.7): `supabase/backup-receipts.sh`, run straight after the database routine,
in the same Git Bash window, so `$STAMP` is still set. It needs `rclone` and the project's S3 access key from
the password manager ("FinTrack prod S3"):

```bash
bash "$HOME/Documents/FinTrack/fintrack/supabase/backup-receipts.sh" prod "$STAMP"
```

- It asks for the S3 endpoint, region, key ID and secret, and the backup passphrase, at prompts that don't
  echo the key or the passphrase. They live only in the script's environment and are gone when it ends.
- It refuses to run without that stamp's database files, or if that stamp's receipts folder already exists.
- It lists the bucket first, so a wrong key fails instead of looking like an empty bucket. Then each file
  streams from Storage through `gpg` to disk; no unencrypted copy is written. A failed file is deleted and
  counted.
- **The checks** are built in: the bucket's file count and bytes (`rclone size`) against the backup's
  `.gpg` files and their decrypted bytes. Expected: `receipts failed: 0` and `receipt checks: PASS`.
- The S3 key bypasses every Storage policy: it is as powerful as the database password. It is typed only at
  the prompts. Never put it in an rclone config file (`rclone config` is never run), the repository or chat.
  The app never uses it. The endpoint and region are on the dashboard's Storage → S3 Connection page; they
  aren't secret.
- Every backup downloads the whole bucket, so it uses Storage egress about equal to the bucket's size
  (Free-Tier Constraints).
- The scripts are run as files, not pasted: the development rehearsal showed that long multi-line pastes
  into Git Bash can arrive garbled. `.gitattributes` keeps them with Unix line endings, which Git Bash needs.

**Row counts for a drill:** when a backup will be drilled, run `supabase/row-counts.sql` in the backup's
project's SQL Editor straight after the backup, and keep the numbers with the drill's notes (numbers only,
no data).

**The restore drill** (unit 2.7): `supabase/restore-drill.sh`. It proves a backup is complete and loads,
without touching either project's tables. Run it after the first production backup that holds real
receipts, then once a year and after any change to the routines. It needs the backup's project's session
string (to read the `auth` schema's structure only), both projects' S3 keys and the passphrase:

```bash
bash "$HOME/Documents/FinTrack/fintrack/supabase/restore-drill.sh" prod <YYYY-MM-DD-HHMM>
```

What it does, in order:

1. Refuses to start if `~/fintrack-drill` exists, a server answers on port 55432, or development's
   `receipts/restore-drill/` folder isn't empty (each means an earlier drill wasn't torn down).
2. Starts a throwaway Postgres server in `~/fintrack-drill`: `localhost` only, port 55432, in UTC.
3. Loads the `auth` schema's structure from the backup's project (`pg_dump --schema-only`, no data), then
   the backup's `auth` rows with `SET session_replication_role = replica`, then the `public` file with
   `pg_restore --exit-on-error`. The auth rows go first, so a public foreign key to `auth.users` finds them.
4. Decrypts each receipt into `rclone rcat` at its own path under development's `receipts/restore-drill/`.
   A 6 MiB streaming cutoff uploads each receipt (at most 5 MB) in one piece, so its MD5 hash is kept for
   check 5.5.
5. The checks:
   - 5.1 finished migrations against the repository's migration folders;
   - 5.2 the row counts from `supabase/row-counts.sql`, for the owner to compare with the SQL Editor's;
   - 5.3 rows whose user is missing from `auth.users`, per table;
   - 5.4 finished, attached receipts without a file in the backup;
   - 5.5 `rclone check` of the project's bucket against the restored copy (excluding `restore-drill/`),
     falling back to `--download` if any hash can't be compared.
6. The tear-down, whenever the script ends, also after a failure or Ctrl+C: purge `restore-drill/` (only
   that exact path), stop the server, delete `~/fintrack-drill`, print the minutes taken.

Expected results: `auth tables: 3 of 3` with `load errors: 0`, `auth rows: ok`, `public: ok`,
`receipts restore failed: 0`, 5.1's two numbers equal, 5.2 matching the SQL Editor, 5.3 `0 in all … tables`,
5.4 `0`, 5.5 `0 differences found`, `restore-drill files left: 0`, and `drill: PASS`. In the rehearsal
(`dev`), the same development key reads the backup's bucket and writes the drill's copy, so the dev S3
values are asked once.

Record the date, the minutes and pass or fail for each check here and in the progress tracker: no data,
counts by user or file names.

Drill log:

| Date | Backup | Minutes | Result |
| --- | --- | --- | --- |
| 2026-12-04 | development (rehearsal) | under 1 | PASS: every check; row counts matched |
| 2026-12-04 | production (first, with receipts) | under 1 | PASS: every check; row counts matched |

**Recovery outline** (not rehearsed; the drill proves the backup's parts load). If a project is lost,
restore into a fresh Supabase project:

1. Create the project (Postgres 17 or newer), then the `prisma` role and its grants, as in unit 0.3.
2. As `postgres`, load the `auth` rows with `SET session_replication_role = replica` first.
3. As `prisma`, `pg_restore --no-owner --no-privileges` the `public` file; check `migrate status` and the
   check query; Data API off; Security Advisor.
4. Create the `receipts` bucket and run `supabase/storage-receipts.sql`, then an S3 key, and decrypt each
   receipt into `rclone rcat` at its own path (`receipts/<user_id>/<id>.<ext>`).
5. Point Vercel's environment variables, Google sign-in and the auth settings at the new project, then
   repeat the production checks.

**Rules:**

- Never write an unencrypted backup to disk. The drill's throwaway server is the one exception: it listens on
  `localhost` only and its folder is deleted at the end.
- Never put a backup in the project folder, GitHub, chat or an issue.
- Never restore into production with this routine, and never into either project's tables. The drill
  restores receipts only into development's `restore-drill/` folder, which is purged at the end.
- S3 keys exist only at the prompts and in the shell's environment; delete a key at once in the dashboard if
  it is ever exposed, and create a new one.
- The agent never runs these routines against production.

An off-machine copy is not planned (owner's decision, 2026-12-03).

### Free-Tier Constraints

- The free plan allows two active projects, and both were active at the same time (confirmed in
  unit 0.3). The development project has no daily job, so it may pause when unused and need
  restoring.
- Supabase Free has limited storage, so receipts have a size limit: 5 MB each and 5 per entry (unit
  2.7). Every receipt backup downloads the whole bucket, so it uses Storage egress about equal to the
  bucket's size; the drill uploads that much again into development and checks it.
- Free projects pause when they don't get "sufficient user database activity over the past week".
  Supabase says "a few user requests to the database each day" is typically enough, but doesn't say
  whether a scheduled `SELECT 1` counts. Production's daily `heartbeat` started on 2026-11-16; on
  2026-11-23, after 8 daily runs, the owner confirmed production was still active, not paused. A paused project can be restored
  for up to 1 year (Supabase docs, checked 2026-11-16).
- Supabase Free has no automatic backups (confirmed in unit 0.7), so the owner runs the manual routine in
  Backups.
- Vercel Schedules (checked 2026-11-15) are in public beta, and Vercel calls Cron Jobs legacy. On
  Hobby: up to 100 static schedules per deployment and 5,000 runs per billing period (manual runs
  count), at most every 15 minutes, starting within a 15-minute jitter window, in a named time zone.
  Path targets aren't retried, and a run can be skipped or delivered twice, so scheduled work must be
  idempotent and catch up on the next run. Alerts fire when a transaction is saved, not from a schedule.
- Frankfurter publishes 30 currencies (checked 2026-11-25; BGN was dropped after Bulgaria joined the
  euro). FinTrack offers exactly those, so every code can be converted in Phase 3.
- **Frankfurter (unit 3.1, checked 2026-12-05):** v1 is deprecated (no shutdown date); FinTrack uses v2
  with `providers=ecb`, the European Central Bank's reference rates only: the same 30 currencies, the
  ECB's published digits (at most 6 decimals seen), one date per publication, weekdays only (no rates on
  ECB holidays such as 25 December or 1 May), never revised. v2's default blends about 112 sources and
  rounds, and is not used. No API key or quota ("rate-limited to prevent abuse"), no SLA, storing rates is
  allowed, attribution appreciated but not required. The ECB publishes around 16:00 CET (23:00
  `Asia/Singapore` in winter); answers are cached by Cloudflare for hours. A date with no publication
  answers with the latest one within 14 days, under its own date; a date before 1999-01-04 or in the
  future, or an empty range, answers `200` with `[]`; an unknown currency or a bad date answers `422`
  (`{"status":422,"message":"…"}`). 1999-01-04 has 25 of the 29 quotes. A 366-day range is about 470 KB.
- **Frankfurter, checked again for unit 3.2 (2026-12-09):**
  - Every publication from 2024-12-31 to 2026-12-08 has all 29 quotes. A range from 2025-01-01 (an ECB
    holiday) starts with 2024-12-31.
  - Range answers carry `Cache-Control: public, max-age=86400`, and Frankfurter doesn't document when it
    takes in the ECB's rates. So a range asked for before the day's publication may stay cached without it
    for up to a day; the next run's catch-up picks it up.
  - Vercel (2026-12-09): Schedules are still in beta. Path targets send `Authorization: Bearer
    <CRON_SECRET>` and are never retried. A run can be delivered twice or skipped. Hobby functions may run
    for up to 300 seconds. Private function targets are beta and have no documented Next.js support.
- Supabase's built-in auth email reaches only the Supabase team, at about 2 per
  hour. That suits a single owner; other email sign-ups would need custom SMTP.

## Deployment

- **Vercel Hobby**, linked to the GitHub repository. `main` deploys to production at the project's
  `*.vercel.app` address; there is no custom domain. Preview deployments of `development` are off
  (`git.deploymentEnabled` in `vercel.json`) until Phase 1 revisits them.
- Functions run in `syd1` and on Node 24 (`engines.node` in `package.json`, since Vercel's default is
  newer). Both are set in the repository, not only in the dashboard.
- Production's `DATABASE_URL` (transaction pooler) and `CRON_SECRET` are set in Vercel for Production
  only, as the **Secret** type (write-only after saving; Vercel's newer name for Sensitive). `DIRECT_URL` is never set in Vercel: the build doesn't run migrations, and
  production schema changes follow Production Migrations above.
- Production's `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are also set in
  Vercel for Production only (Config type is fine; they are public). `NEXT_PUBLIC_` values are inlined at
  build time, so a change needs a redeploy.
- CI's `checks` and `e2e` builds set a placeholder `DATABASE_URL`, because `lib/db/client.ts` needs it
  when the build loads a route that imports the data layer. Nothing connects to it. They also set
  placeholder Supabase values (`http://127.0.0.1:54321`, `sb_publishable_placeholder`) that nothing
  listens on, so CI never reaches a real Supabase project.
- Schedules: `heartbeat` calls `POST /api/cron/heartbeat` at 03:00 `Asia/Singapore` and runs a
  read-only `SELECT 1`. `fx-rates` (unit 3.2) calls `POST /api/cron/fx-rates` at 06:00 `Asia/Singapore`
  (22:00 UTC the day before, 7 to 8 hours after the ECB publishes). Both are path targets with
  `CRON_SECRET` (3.2 Question D). `recurring` (unit 4.2) calls `POST /api/cron/recurring` at 00:05
  `Asia/Singapore` (4.2 Question B; 16:05 UTC the day before), so a day's entries are there from its start.
  About 90 runs a month in all, of Hobby's 5,000. Later jobs add their own schedule and route.
- A deployment keeps the `CRON_SECRET` it was built with. To rotate it, change it in Vercel, redeploy,
  and check the next run.

## Auth and Access Model

- Every user signs in through Supabase Auth with email and password, or Google (unit 1.3). Facebook was
  removed on 2026-11-18 (owner's decision).
- Sessions live in cookies set by `@supabase/ssr`. `proxy.ts` refreshes the session (unit 1.1a) and
  applies the route rules (unit 1.2a), but it is not the authorization boundary.
- **Session cookie flags:** `SameSite=Lax`, a 400-day `maxAge` (`@supabase/ssr`'s defaults), and
  `Secure` when the request came over HTTPS (`lib/auth/cookie-options.ts`, passed by both clients as
  `cookieOptions`; from `x-forwarded-proto`, or the URL's protocol in the proxy). `@supabase/ssr`'s
  defaults have no `secure`; this was found by unit 1.1a's production check 8 and fixed on 2026-11-19
  without a separate spec (owner's decision). Not `HttpOnly`, by `@supabase/ssr`'s design.
- **Route rules (unit 1.2a, `lib/auth/routes.ts`):** pages are protected by default. The public pages
  are listed in `lib/auth/paths.ts`: guest pages (`/sign-in`, `/sign-up`, `/forgot-password`; signed-in
  users go to the dashboard), open pages (`/reset-password`, `/check-email`, `/auth-error`; both states,
  and `/reset-password` must stay open because a reset link signs the browser in), and the
  passed-through `/auth/*` and `/api/*`. `/` goes to `/sign-in` signed out and `/dashboard` signed in.
  A signed-out visit elsewhere goes to `/sign-in?next=<path and query>`, and `signIn` returns there
  through `safeReturnPath` (same-origin app pages only). Only `GET` and `HEAD` are redirected; Server
  Actions are `POST`s and authorize themselves. Redirects are `307` and carry any refreshed session
  cookies. If the session can't be verified, the browser counts as signed out.
- Pages and Server Components get the user through `requireUser()`, which redirects to `/sign-in`
  without a session and to `/two-factor` while the 2FA code is owed (a second line behind the proxy).
  Server Actions that touch user data use `getSignedInUser()` and return an error result; only auth code
  (the 2FA step, the reset flow) reads `getCurrentClaims()` directly.
- Server code identifies the user with `supabase.auth.getClaims()` (through `getCurrentClaims()`), never
  `getSession()`. Both projects use ECC (asymmetric) JWT signing keys, so claims are verified locally
  without a call to Supabase Auth.
- **Email and password (unit 1.1a):** every step (sign up, sign in, sign out, request reset, set a new
  password) is a Server Action; there is no browser Supabase client. Email confirmation is on.
- **Email links (unit 1.1a, amended):** the templates stay at Supabase's defaults, because the free plan
  locks them while its built-in email is used. `signUp` and `requestPasswordReset` pass
  `<origin>/auth/confirm?next=<path>` as the redirect, built from the Server Action's `Origin` header
  (`emailRedirectUrl` in `lib/auth/redirect.ts`). The link opens Supabase's verify endpoint, which
  returns there with a PKCE `code`; `/auth/confirm` exchanges it with `exchangeCodeForSession`. This only
  works in the browser that asked for the email, which holds the code verifier cookie. A sign-up opened
  elsewhere is still confirmed (the user then signs in); a reset must be requested again in the right
  browser. `/auth/confirm` also handles token-hash links (`verifyOtp`), so adding custom SMTP and the
  token-hash templates later lifts the limit with no code change. `next` is checked against an allowlist
  (`/dashboard`, `/reset-password`).
- **Google sign-in (unit 1.3):** the "Continue with Google" form on `/sign-in` and `/sign-up` posts to
  the `signInWithGoogle` Server Action (React's form-action shape, so it works without JavaScript). It
  builds `<origin>/auth/callback?next=<safe path>` with `oauthRedirectUrl` (`lib/auth/redirect.ts`) from
  the request's `Origin` header, and calls `signInWithOAuth`, which makes no network call: it returns
  Supabase's authorize URL and stores the PKCE code verifier in a cookie. The browser goes to Supabase,
  Google, Supabase's own callback, then `/auth/callback`, which exchanges the `code` (same browser only)
  and checks `next` again with `safeReturnPath`. Failures (a cancel, a refusal, no or bad code, a failed
  exchange) go to `/sign-in?error=google`, where the form shows one message and removes the parameter.
  Only a safe `error` code is logged, never `error_description`. Supabase links a Google identity to an
  existing user with the same verified email; there is no linking UI. Facebook was removed on
  2026-11-18 (owner's decision).
  - **Setup:** one Google OAuth client (Web application) in the owner's Google Cloud project, shared by
    both Supabase projects, with both projects' Supabase callback URLs as redirect URIs. Its secret lives
    only in each Supabase project's Google provider settings, never in the app, Vercel or GitHub.
  - **Audience:** Google's app stays in **Testing**, but that doesn't limit who can sign in: Google admits
    any account when an app asks only for `openid`, `email` and `profile`. Owner-only is enforced by
    Supabase's **"Allow new users to sign up"**, turned off in both projects (2026-11-18). No new account
    can be created by Google or email; the owner's existing account signs in either way. A blocked Google
    sign-up comes back to `/auth/callback` with an OAuth `error`; a blocked email sign-up gets the generic
    message. Opening sign-up is a Phase 12 open question.
  - The existing Redirect URLs (`<origin>/**`) already cover `/auth/callback`.
- **Reset link re-click (unit 1.1b):** Supabase uses up an email link on its first click. Requesting a
  reset sets a `fintrack-reset-pending` cookie (`lib/auth/reset-pending.ts`; value `1`, HttpOnly,
  SameSite=Lax, `Path=/`, 1 hour to match Supabase's Email OTP Expiration). It is set on every path to
  the check-email page, so it reveals nothing about the account. When a reset link no longer works,
  `/auth/confirm` sends the browser to `/reset-password` instead of `/auth-error` only if `next` is
  `/reset-password`, the cookie is present and the browser is signed in. `updatePassword` (on success)
  and `signOut` delete it. The cookie is a hint, never a permission: the session is what allows the
  password change, and other browsers still get the error page.
- **Supabase URL Configuration:** each project's **Site URL** is its own app (development
  `http://localhost:3000`, production `https://fintrack-kappa-blush.vercel.app`), and its **Redirect
  URLs** list only that origin (`http://localhost:3000/**`, `https://fintrack-kappa-blush.vercel.app/**`).
  A redirect outside the list falls back to the Site URL's home page, so email links only work from that
  origin (the dev server must run on port 3000).
- **Passwords:** at least 8 characters, with a lowercase letter, an uppercase letter and a digit; at most
  72. Both projects enforce it ("Lowercase, uppercase letters and digits"), and the Zod schema mirrors
  it, so a caller bypassing the app can't set a weaker one. Leaked-password checks need a paid plan.
- **No account enumeration:** sign-up and password reset always end on the same check-email page, and
  sign-in has one message for a wrong email or password.
- **Public Supabase variables:** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
  per project (development in `.env.local`, production in Vercel, Production only). Both are public by
  design. The secret key (`sb_secret_…`) and the `service_role` key are not used. Since unit 2.7 each
  project also has a Storage S3 access key, which bypasses every Storage policy: it is the owner's, for
  backups only, typed at the backup scripts' prompts and never stored in a file, the repository, the app
  or chat. If one is ever exposed, delete it in the dashboard at once and create a new one.
- **Two-factor authentication (unit 1.4):** optional, authenticator apps (TOTP) only, turned on and off
  in Settings → Security. Supabase Auth's MFA, free on every plan, through the server client (no browser
  Supabase client).
  - **Session states** (`lib/auth/assurance.ts`): `signed-out` (no verified token, or Supabase no longer
    accepts the session); `needs-2fa` (token at `aal1` and the user has a **verified** TOTP factor);
    `signed-in` (`aal2`, or `aal1` with no verified factor). An `aal2` token needs no network call. An
    `aal1` token asks Supabase (`getUser()`) for the factors, because they aren't in the token and the
    session cookie's copy of the user can be edited by the browser. If Supabase can't answer, the session
    is `needs-2fa` (fail closed). React's `cache()` shares the answer within a render.
  - **Route rules for `needs-2fa`:** `/`, guest pages and protected pages go to
    `/two-factor?next=<page>`; `/reset-password` goes to `/two-factor?next=/reset-password`, so a reset
    link can't skip the code; `/check-email`, `/auth-error`, `/auth/*` and `/api/*` are unchanged.
    `/two-factor` itself sends signed-out browsers to `/sign-in` and signed-in ones on to
    `safeTwoFactorNext(next)` (a safe app page, or `/reset-password`).
  - **Sign-in paths:** `signIn` and `/auth/callback` read the user from Supabase's own response and go to
    `/two-factor?next=…` when it has a verified TOTP factor. `verifyTwoFactor` checks the code with
    `mfa.challengeAndVerify`, which raises the session to `aal2`. `updatePassword` refuses `needs-2fa`.
  - **Setup and removal:** `startTwoFactorSetup` removes any abandoned (unverified) factor, then enrolls
    one (`friendlyName` "Authenticator app", `issuer` "FinTrack") and returns the QR code and setup key to
    the browser only (never in a server render). Verifying the first code signs out the user's other
    sessions (Supabase's behaviour). Turning it off needs a current code, then `unenroll` and a session
    refresh. One TOTP factor per user.
  - **Lost authenticator app:** no in-app recovery. The owner keeps the setup key in the password manager
    (it can set up any authenticator app again); the last resort is the Supabase dashboard
    (Authentication → Users → the user → remove the MFA factor). The owner's Supabase account has its own
    2FA, since the dashboard is that last resort. Supabase's MFA recovery codes are experimental in
    auth-js 2.119.0 and not used.
  - Codes, setup keys, QR codes, `otpauth://` URIs and factor IDs are never logged.
- Every user-owned row has one owner, its `user_id`. There is no sharing and there
  are no admin roles, so only the owner can read or change a row.
- Server Actions and Route Handlers get the user ID from the verified session, never
  from client input.
- Prisma connects as the dedicated `prisma` role, created with `BYPASSRLS` as in Supabase's
  Prisma guide (unit 0.3). Unit 0.4 confirmed it in practice on development: with RLS forced on and
  no policies, `prisma` could still insert and read rows. RLS therefore doesn't limit Prisma
  queries; the data layer's `user_id` filters enforce per-user access.
- Tables the `prisma` role creates give `anon` and `authenticated` no `select`, `insert`, `update`
  or `delete` privileges. This was checked on development in unit 0.4, including `_prisma_migrations`.
- Tables created by `postgres` still received full grants for `anon`, `authenticated` and
  `service_role` in production, despite Supabase's 2026-10-30 change. Production's `_prisma_migrations`,
  created when unit 0.4's `migrate deploy` ran as `postgres`, had them. On 2026-11-16 the owner moved it
  to `prisma` and revoked those grants (see Production Migrations, step 1). Migrations must run as
  `prisma`.
- The Supabase Data API is turned off in both projects (owner's decision, unit 0.4, 2026-11-13), so
  its REST and GraphQL endpoints answer for no table. Supabase Auth and Storage are separate
  services and aren't documented as needing it; unit 1.1a's hand checks confirmed sign-up, sign-in and password
  reset work with it off (2026-11-16).
- Browser access to data is therefore blocked three ways: no Data API, no grants for `anon` and
  `authenticated`, and RLS with no public policies. Security Advisor's Info item "RLS enabled, but
  no policies exist" is expected on every table and is not a problem.
- Receipts (unit 2.7) are served only through `GET /transactions/attachments/<id>`, which checks the
  session, 2FA and ownership each time, then redirects to a Storage URL that lasts 60 seconds. The app
  reaches Storage only with the user's own session, so the bucket's policies check the folder and 2FA a
  second time: an `aal1` session of a user with 2FA can't upload, open or delete even in their own folder
  (tested in `two-factor-flow.spec.ts`). Uploads go from the browser straight to Storage through a signed
  upload URL (one path, 2 hours, no overwriting), made only after the server's checks; the server then
  checks the stored file's real size and first bytes before the receipt counts. There is no Supabase
  client in the browser bundle.
- Scheduled routes require the `CRON_SECRET` bearer token, compared in constant time, and refuse
  every request when it isn't set.

## Invariants

1. Money is never a JavaScript float: `numeric` in Postgres, Prisma `Decimal` on the
   server, and decimal strings across to the client. Outside the database an amount is one canonical
   string (unit 2.1): ASCII digits, no grouping or sign, no leading zeros, exactly the currency's decimal
   places (`"1234.50"`, `"1500"` for JPY). Amounts are always above 0, up to 999,999,999,999; a
   transaction's direction is its own field. Balances and opening balances (unit 2.4) are signed
   canonical strings (`"-1200.00"`, never `"-0.00"`); a transaction's amount stays above 0.
2. Every transaction keeps its original amount and currency. Converted values come
   from the dated `fx_rates` table, so changing the preferred currency never rewrites
   history.
3. Every user-owned row has a `user_id`, and all queries go through the server-only
   data layer, which requires it. Prisma Client is never imported outside `lib/db`. The one exception
   (unit 4.2): a scheduled job may list rows across users, and only their IDs and owners
   (`listDueRules`); every write that follows filters on each row's own `id` and `user_id`.
4. RLS is on for every table, with no public policies, so the browser cannot query
   data directly.
5. Mutations verify auth and ownership on the server and validate input with Zod
   before any logic runs.
6. If a user has 2FA enrolled, every sign-in method must complete it before data
   access (unit 1.4: `requireUser()` for pages, `getSignedInUser()` for data actions).
7. Receipts stay in a private bucket, and the database holds only their metadata. A receipt's row
   outlives its entry until its file is gone, so no file is ever lost track of (unit 2.7).
8. Scheduled jobs are idempotent: a unique key on rule and date means a retry cannot
   double-post.
9. Per-user data is not cached by default. If cached later, the user ID is an explicit
   argument, and `cookies()` is read outside the cached scope.
10. External providers sit behind interfaces, and any provider tokens are encrypted at
    the app level.
11. Data is encrypted in transit with TLS and at rest by the database and storage
    platform.
