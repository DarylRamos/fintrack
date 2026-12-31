# Progress Tracker

Update this file after every meaningful implementation change.

## Current Phase

- **Phase 4 (Recurring transactions) is complete (2026-12-15):** units 4.1a, 4.1b and 4.2 reached
  production together (pull request #19, `06ae599`; the migration `20261213003701_recurring_rules`
  applied; production checks passed). Next: Phase 5, Dashboard.
- **Units 5.1 and 5.2 are complete and in production (2026-12-23):** the dashboard summary and the breakdown
  were merged into `main` together (pull request #20, `59e1563`; no migration); CI and the owner's production
  checks passed.
- **Phase 5 (Dashboard) is complete (2026-12-24):** unit 5.3, spending and income trends, reached production
  (pull request #21, `179836c`, merged as `a8fb5ec`; no migration); CI and the owner's production checks
  passed. It adds the Trends card after the Breakdown: one Income and Expenses line chart by month, following
  the period picker, with a "Show as table" alternative (no links; Question E's Alternative). From the owner's
  hand checks (revisions 1 and 2): no converted figure shows a rate line or rate date any more, and the Profile
  page's Preferred currency helper names the European Central Bank's daily reference rates ("Leaves out …
  with no exchange rate." stays). Spec: `context/feature-specs/phase-5/5.3-spending-and-income-trends.md`.
  Next: Phase 6, Budgets and alerts (its first unit's spec).
- **Phase 6 started 2026-12-24:** unit 6.1, budgets with usage indicators
  (`context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md`), is written: one migration (`budgets`),
  the Budgets page, a budget's page, and usage bars from the dashboard's `sumByCategory` and `convertGroups`
  (no new SQL, no alerts). **Questions A to H answered 2026-12-24:** all as recommended except **C, the
  Alternative**: every limit is in the preferred currency, and changing that currency on the Profile page converts
  every limit at the latest rate, in the same database transaction (rounding drift accepted). **Built on
  `development` 2026-12-24** after the go signal: migration `20261224002223_budgets` applied to development only;
  `lib/budgets` (usage, limit conversion, build), `lib/db/budgets.ts`, the Budgets page and a budget's page
  (`components/budgets`, `app/(app)/budgets`), and the Profile page's currency change converting every limit
  (`saveProfile` locks the profile row; `stale`, `no-rate` and `too-large` save nothing). Lint, typecheck and
  build clean; 1,594 unit tests; 200 database tests (throwaway Postgres 17); Playwright: 198 passed, 33 skipped,
  none failed. **Owner's hand checks (Manual Task 2) passed 2026-12-25.** **Committed on `development` (`235a669`, 2026-12-25).** **Production (2026-12-25):** the owner took the backup, applied `20261224002223_budgets` with `migrate deploy` and ran the check query; pushed to `development`. **Complete and in production 2026-12-26:** merged in pull request #22 (`a9e2066`); production checks passed. Next: unit 6.2's spec (notifications table and the in-app notification center).
- **Unit 6.2, the notifications table and in-app notification center: spec written 2026-12-26**
  (`context/feature-specs/phase-6/6.2-notifications-and-notification-center.md`): one migration (`notifications`), the
  bell with an unread count, the Notifications page, and the header's planned redesign (greeting, settings, bell,
  avatar). Nothing creates an alert until 6.3. **Questions A to G answered 2026-12-26:** as recommended, plus Mark as
  unread (B) and Delete (D) on each notification, and E, the Alternative (the count is also checked on returning to the
  tab). It reaches production with 6.3. **Built on `development` 2026-12-26** after the go signal: migration
  `20261226031324_notifications` applied to development only. Lint, typecheck and build clean; 1,627 unit tests; 210
  database tests (throwaway Postgres 17); Playwright: 208 passed
  over the runs, 34 skipped (one phone-menu test failed once, then passed 30 of 30; see the spec). **Owner's UI change
  built 2026-12-27:** greeting and Settings icon removed from the header, the bell and avatar matched, a desktop panel
  with the five newest and View all, unread rows highlighted; then (UI change 2, same day) unread ones first in the
  panel, an All, Unread and Read filter on the page, and icon buttons with tooltips on desktop rows. 1,635 unit and
  211 database tests; Playwright: every test passed over the runs (one test race fixed; see the spec).
  Before UI change 2: Lint, typecheck and build clean; 1,631 unit and 210 database tests; Playwright 212 passed, 35 skipped with
  `--workers=2` (more at once timed out against the development database; see the spec). **Owner's
  hand checks passed 2026-12-27**; the sample notifications are removed. Committed on `development` 2026-12-27 (`f11ce6a`), pushed; CI passed.
- **Unit 6.3, budget and significant-transaction alerts with the notification preferences: spec written 2026-12-27**
  (`context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md`): the alert rules on every
  saved entry and on the daily job's, two switches and the large-transaction amount, one migration.
  **Questions A to E answered the same day, all as recommended; built on `development` 2026-12-27:** migration
  `20261226190555_notification_preferences` applied to development only. Lint, typecheck and build clean; 1,672 unit
  and 227 database tests; Playwright: 215 passed, 36 skipped. **Owner's hand checks passed 2026-12-29**;
  then, at their request, the Notifications card moved from Profile to Settings (Playwright again: 215 passed, 35 skipped). Committed on `development` 2026-12-29.
  Pushed (`366c3aa`); CI passed.
- **Units 6.2 and 6.3 are complete and in production (2026-12-29):** merged into `main` together (pull request #23,
  `a84887e`), after the backup, both migrations and the check query; the owner's production checks passed. Still to
  look at: the log of the first scheduled `recurring` run after the release (`ok`). Next: unit 6.4's spec (the budget
  summary on the dashboard).
- **Unit 6.4, the budget summary on the dashboard: spec written 2026-12-29**
  (`context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md`): rewritten the same day at the
  owner's request as a message: a congratulation when within budget, or where it went over with insights (day it went
  over, biggest day, against last month). Display only, no migration. **Questions A to E answered
  2026-12-29, all as recommended; built on `development` the same day**, no migration. Lint, typecheck and build clean;
  1,708 unit tests; Playwright: 216 passed, 36 skipped, none failed. Not committed. **Then, at the owner's request (2026-12-29):** the
  section moved below Trends. The owner also asked for budgets by month (the dashboard's month shows that month's
  budgets; a year shows a summary and a chart of months over and within budget). Budgets store one limit with no month,
  so this is a new unit with a migration, **6.5**.
- **Unit 6.5, monthly budgets, the total budget and the year chart: spec written 2026-12-29**
  (`context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md`). Questions A to F answered: a "Repeat every
  month" toggle in the Add dialog (A); B to E as recommended; F: released together with 6.4. The owner also asked for the
  total of a month's budgets on the Budgets page and the dashboard. G to K answered the same day: the toggle
  starts off; new budgets start this month; the total counts budgeted categories only, with a dashboard note for spending
  outside the budgets; month and year dropdowns on the Budgets page; a budget's category is fixed. Approved and
  **built on `development` 2026-12-29**, migration `20261229040000_budget_limits` applied to development only. Lint,
  typecheck and build clean; 1,758 unit tests; 238 database tests (throwaway Postgres 17); Playwright: 213 passed, 36 skipped by design, 1 failed, 2 not run because of it. The failure was the preferred-currency
  save showing no result within 5 seconds; cause not confirmed. That spec then passed 4 of 4 reruns, and the 2 specs
  not run passed too, with no code change.
  **Hand checks passed 2026-12-30. Revision 1 the same day, at the owner's request:** Budgets is now a short card in the
  Breakdown, right of Expenses, with a Goals place ("Coming soon.") right of Income and Assets at full width below; built, no
  migration, 1,759 unit tests; Playwright: 216 passed, 36 skipped by design, none failed. **Revision 2, the same day:** Assets beside Income and expenses
  by month on top (no "Trends" heading), and smaller side margins on every page; Playwright: 216 passed, 36 skipped, none failed. **Revision 3:** the monthly chart as
  overlapping areas on the left, horizontal category bars, wider Goals and Budgets. **Revision 4:** a scrollbar that
  shows only while scrolling and takes no room, so every page has the same margins; sample entries in the owner's development
  account ("Sample data"); Playwright: 217 passed, 37 skipped by design, none failed. The owner
  approved the layout, committed and pushed 2026-12-31. Next: CI, then the release (backup, migration, merge).
- **Phase 5 started 2026-12-16:** unit 5.1, dashboard summary metrics
  (`context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md`), was approved with the owner's answers
  (A: a period picker, This month, Last month and This year; C: an Investments card reading "No investments
  yet"; B, D and E as recommended) and **built on `development` (2026-12-16)**, no migration. 1,408 unit tests,
  168 database tests on a throwaway local Postgres, the whole Playwright suite (191 passed), lint, typecheck and
  build pass. Not committed.
- **2026-12-17, before the hand checks:** the owner asked for an All time period, any past month or year, and
  pie charts for categories and assets. Answers R-A to R-H all as recommended (R-H: ordinary numbers for
  drawing only). 5.1 gains **revision 1** (Month / Year / All time tabs with a month or year dropdown); the
  charts are a new unit **5.2, category and asset charts**
  (`context/feature-specs/phase-5/5.2-category-and-asset-charts.md`); the trend charts move to 5.3. Both specs
  are written; 5.1's **revision 1 is built on `development` (2026-12-17)**, no migration: 1,424 unit tests,
  171 database tests, the whole Playwright suite (191 passed), lint, typecheck and build pass; waiting for the
  owner's hand checks, not committed. **2026-12-18:** at the owner's request, before the hand checks, the
  dropdowns moved below the tabs with the range beside them, and the Month tab now has separate month and year
  dropdowns (see the 5.1 spec, Layout Change); unit tests, lint, typecheck, build and the dashboard Playwright
  spec pass. **5.2 is built on `development` (2026-12-18)** after its go signal: three donut charts under
  the summary (Expenses and Income by category for the period, Assets by account as of today), no migration
  or new dependency; 1,461 unit tests, 174 database tests, the whole Playwright suite (192 passed), lint,
  typecheck and build pass; waiting for the owner's hand checks with 5.1's, not committed. Its O-1 was
  answered before the build (the user's "Other" category folds into the "Others" slice). The builds use the UI UX Pro Max and shadcn skills.
  Follow-ups after the owner's first look (not committed): a React `key` console error from the ring labels
  and a Recharts zero-size warning were fixed (2026-12-18/19); then, at the owner's request (2026-12-19), the
  ring no longer prints percentages, slices are separated by a 1px line, and hovering (or the keyboard) shows
  a pointer with the name, amount and percentage instead of a tooltip box (see the 5.2 spec's notes).
  Then (2026-12-20, owner's requests): a thicker ring with only the total in the hole, and the shared page
  column in `app/(app)/layout.tsx` widened from `max-w-6xl` to `max-w-screen-2xl` (1536px) so every sidebar
  page keeps only its side padding on wide screens (`ui-context.md` → Content → Container).
  **2026-12-21:** the owner's hand checks for 5.1 and 5.2 passed; then, at their request, before the commit:
  every slice is labelled beside the ring with a line (no legend, no assets rate line; hover still pops the
  slice), the dashboard's spacing is tighter, and the page column is `max-w-7xl` (1280px), between the two
  earlier widths. Then (same day): the category charts became lists stacked in the first column (Income on
  top), Assets by account keeps its labelled ring across the other two columns, and the summary cards are
  tighter top and bottom. Unit tests, lint, typecheck, build and the Playwright suite pass.
  Later (same day): hand checks passed again; then, at the owner's request: the category lists are a table
  (Category | Amount | Share, column dividers), titled "Income" and "Expenses", and the dashboard's cards are
  `rounded-lg`; then the same `rounded-lg` for the cards on every page (dialogs and the status toast
  keep `rounded-xl`). Unit tests, lint, typecheck, build and the Playwright suite pass. Hand checks passed;
  **committed on `development` (`02a0a19`, 2026-12-21)**, with the Phase 4 production records and the zoom-guard
  move committed just before it (`b4200c0`). Pushed; CI passed; merged as pull request #20 (`59e1563`) and the
  production checks passed (2026-12-23).
- Phase 3 (Multi-currency) is complete (2026-12-10): unit 3.1 (2026-12-08), unit 3.2 (in production
  2026-12-09) and unit 3.3, conversion and consolidated totals
  (`context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md`, in production 2026-12-10). Phases 0
  (Foundation, go signal 2026-11-06), 1 (Auth and profiles, 2026-11-27) and 2 (Transactions, 2026-12-04)
  are complete. Next: Phase 4, Recurring transactions.
- Phase 4 started 2026-12-11: unit 4.1 is split into 4.1a, recurring rules
  (`context/feature-specs/phase-4/4.1a-recurring-rules.md`), and 4.1b, the Repeat option and accounts with rules
  (`context/feature-specs/phase-4/4.1b-repeat-option-account-rules.md`). Both specs were approved on
  2026-12-13. **4.1a is built, hand-checked and committed on `development` (2026-12-13)**; **4.1b is
  built, hand-checked and committed on `development` (2026-12-14)**; both are pushed, and CI passed (`96cf092`, 2026-12-14). **4.2, the daily posting job**
  (`context/feature-specs/phase-4/4.2-daily-recurring-posting.md`), was approved with every recommended
  answer and **built on `development` (2026-12-14)**; the owner's hand checks passed, including the local run against
  development (2026-12-15). Committed and pushed 2026-12-15; CI passed (`4260cf6`). All three are in
  production (2026-12-15).

## Current Goal

- Units 1.1a to 1.5 are complete and in production (unit 1.5 on 2026-11-27), which completes Phase 1.
  Units 2.1 (money module) and 2.2 (transaction create, edit and delete) are complete and in production
  (pull request #9, `46bb974`, 2026-11-27). Unit 2.3, categories and tags, is complete and in production
  (pull request #10, `50b4d9e`, 2026-11-27). Unit 2.4, Accounts (`context/feature-specs/phase-2/2.4-accounts.md`),
  is complete and in production (pull request #12, `823e2fa`, 2026-12-01), with the owner's UI changes
  (own pages for accounts and transactions, status pop-ups, Add transaction in a dialog, the phone Back
  button and back gesture). Unit 2.5, transfers (`context/feature-specs/phase-2/2.5-transfers.md`), is complete
  and in production (pull request #13, `43ad0f2`, 2026-12-01; production checks passed). Unit 2.6,
  transaction history with filters (`context/feature-specs/phase-2/2.6-transaction-history-filters.md`), is
  complete and in production (pull request #14, `89d5f02`, 2026-12-02; production checks passed). Unit
  2.7, receipt attachments, receipt backups and the restore drill
  (`context/feature-specs/phase-2/2.7-receipt-attachments.md`), is complete and in production (pull request #15,
  `19506fa`, 2026-12-04; production checks passed; the first production backup with receipts and the
  production restore drill passed, row counts matched). This completes Phase 2. Next: Phase 3,
  Multi-currency. Unit 3.1, the exchange rate provider interface and Frankfurter adapter
  (`context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md`), is complete (`7dc83bb` on `development`,
  CI passed, 2026-12-08). Unit 3.2, the daily rate sync into `fx_rates`
  (`context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md`), is complete and in production (`b3aa82c`, CI
  passed, migrated and merged into `main` with 3.1, 2026-12-09; the first production run inserted 14,384
  rates from 2024-12-31 and completed the backfill). Unit 3.3, conversion and consolidated totals, is complete
  and in production (`9f0ad01`, hand checks and CI passed, merged into `main` with no migration, production
  checks passed, 2026-12-10). This completes Phase 3. Units 4.1a (recurring rules), 4.1b (the Repeat option and accounts with
  rules) and 4.2 (the daily posting job) are complete and in production (pull request #19, `06ae599`,
  2026-12-15; backup, migration and check query done; production checks passed). This completes
  Phase 4. Next: Phase 5, Dashboard.

## Completed

- Context files filled in from the three source documents and the approved plan.
- Unit 0.1: theme tokens, fonts and metadata
  (`context/feature-specs/phase-0/0.1-theme-tokens-fonts-metadata.md`).
- Unit 0.2: shadcn/ui setup and responsive app shell
  (`context/feature-specs/phase-0/0.2-shadcn-setup-app-shell.md`). Completed on 2026-11-12.
- Unit 0.3: Supabase projects, Prisma setup and connection strings
  (`context/feature-specs/phase-0/0.3-supabase-projects-prisma-setup.md`). Completed on 2026-11-13, including
  the owner's production connection check.
- Unit 0.4: First migration with RLS, and the Prisma role's RLS behavior confirmed
  (`context/feature-specs/phase-0/0.4-first-migration-rls.md`). Completed on 2026-11-13, with the migration
  applied to both projects.
- Unit 0.5: Vitest, Playwright, lint and build in CI
  (`context/feature-specs/phase-0/0.5-vitest-playwright-ci.md`). Completed on 2026-11-15; CI passes on
  `development` (all three jobs, about 1 minute).
- Unit 0.7: documented `pg_dump` routine, backup and pause behavior
  (`context/feature-specs/phase-0/0.7-backup-routine-pause-behavior.md`). Completed on 2026-11-16 and not
  committed with 0.6 (see below). The agent's rehearsal on development passed. The owner's first
  production backup passed every check: both files, the list check, 1 migration row, and the auth file.
- Unit 0.6: Vercel deployment and a daily scheduled route protected by `CRON_SECRET`
  (`context/feature-specs/phase-0/0.6-vercel-deployment-daily-cron.md`). Completed on 2026-11-16.
  - Production is at `https://fintrack-kappa-blush.vercel.app`, with functions in `syd1` on Node 24.
  - `heartbeat`: Run Schedule and the first scheduled run (2026-11-16, 03:00 `Asia/Singapore`) both
    returned 200.
  - `DATABASE_URL` and `CRON_SECRET` are the Secret type, Production only.
  - No preview was built for `development`, checked on the combined push.
- Units 0.6 and 0.7 were committed together as `e4b24f5` on `development`; CI run 43779418698 passed.
  Pull request #4 merged them into `main` as `4da9f11` on 2026-11-16, and CI passed on `main` (run
  43781364587).

- Units 1.1a, 1.1b, 1.2a, 1.2b and 1.3 completed on 2026-11-19. Merged into `main` together in pull
  request #5 (`c335788`); CI passed, the deployment succeeded, and the production checks passed (details
  per unit below and in each spec's Production Results).

- **Unit 1.1a** (spec approved 2026-11-16). Done:
  - Dependencies, pinned: `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.119.0, `zod` 4.6.7,
    `react-hook-form` 7.92.0, `@hookform/resolvers` 7.0.6; shadcn `field`, `label`, `dropdown-menu`.
  - `proxy.ts` (session refresh only), `lib/auth/*`, `lib/validation/auth.ts`, the `(auth)` pages and
    Server Actions, `app/auth/confirm`, and the header's user menu.
  - `npm run lint`, `npm run typecheck`, `npm test` (155 tests, 114 new) and `npm run build` pass;
    `npm run test:e2e` passes (48 passed, 14 skipped; 34 new).
  - Email-link amendment (approved 2026-11-16): Supabase's templates are locked on the free plan with
    built-in email, so the owner chose option A. The actions pass a `/auth/confirm` redirect built from
    the request's origin, and `/auth/confirm` also exchanges the default templates' PKCE `code`. The
    check-email and auth-error pages explain the same-browser limit.
  - Hand-check fix (2026-11-16): "Forgot password?" needed two clicks, because a field error appearing on
    blur shifted the centred form. The auth forms now check fields on submit, then as the user types.
  - Hand-check fixes A and C (approved 2026-11-16): `getCurrentClaims()` awaits `io()` before
    `getClaims()`, fixing the "Blocking Route: `Date.now()`" error on signed-in pages; the user menu
    moved from each page header into the app layout, so it stays mounted across navigations; the
    sign-up check-email message no longer claims an email was sent. Lint, typecheck, 155 unit tests,
    build and Playwright (48 passed, 14 skipped) pass.
  - Hand checks 10.2.1 to 10.2.6 pass (2026-11-16); 10.2.7 to 10.2.10 pass (2026-11-17), and the owner
    confirmed fix A (no `Date.now()` overlay while signed in). Sign-in works with the Data API off.
  - The owner added the Redirect URLs in both projects (spec Manual Task 2).
  - The owner set both projects' Site URL and email settings (password rule: 8+ characters, lowercase,
    uppercase and digit), added the Supabase variables to `.env.local` and to Vercel (Production only),
    and reported ECC JWT signing keys in both projects.

  - Committed with unit 1.1b as `96a498d` on `development` (owner's choice on 2026-11-17: one commit for
    both units). CI run 44022765106 passed (all three jobs).

  - Production checks passed on 2026-11-19 after pull request #5 (`c335788`): checks 3, 4 and 5 and the heartbeat refusal (401). Check 1 skipped (the production account
    was created with Google). Check 8 found no `Secure` flag on the session cookie (fixed; see In Progress).
    The scheduled heartbeat shows under Schedules.

- **Unit 1.1b** (spec approved 2026-11-17 with the defaults: clear the cookie on sign-out; no new
  check-email wording). Done:
  - `lib/auth/reset-pending.ts` (the `fintrack-reset-pending` cookie, 1 hour); `requestPasswordReset`
    sets it on every path to the check-email page; `updatePassword` (on success) and `signOut` clear it;
    `/auth/confirm` sends a used reset link to `/reset-password` only with the cookie, a session and
    `next=/reset-password`.
  - `npm test` 175 passed (20 new); lint, typecheck and build pass; Playwright 48 passed, 14 skipped.
  - Docs: `architecture.md`, `code-standards.md`, the 1.1a spec's Notes.

  - The owner confirmed Email OTP Expiration is 3600 seconds in both projects. Hand checks 5.2 to 5.4
    pass; 5.1 opened the reset page (so Supabase keeps `next`), but the URL kept Supabase's
    `#error=…` fragment.
  - Hand-check fix (approved 2026-11-17): `components/auth/clear-auth-error-hash.tsx`, in the auth
    layout, removes Supabase's error fragment from the URL. Playwright 56 passed, 14 skipped.

  - After the fix, the owner repeated 5.1 (plain `/reset-password` URL) and 5.2 (plain `/auth-error` URL):
    both pass (2026-11-17).

  - Committed with 1.1a as `96a498d`; CI run 44022765106 passed.

  - Production checks passed on 2026-11-19 after pull request #5 (`c335788`): 5.1.

- **Unit 1.2a** (spec approved 2026-11-17 with the defaults: return to the requested page; signed-in
  browser tests with a development test account, local only; remove the header's signed-out link).
  Done:
  - `lib/auth/paths.ts` and `routes.ts` (the route rules, `routeDecision`); `proxy-session.ts` reports
    `signedIn` and builds redirects that keep refreshed cookies; `proxy.ts` applies the rules.
  - `safeReturnPath` in `redirect.ts`; `signIn` returns to it; the sign-in form sends the URL's `next`
    at submit time (so `/sign-in` stays static).
  - `requireUser()` in `session.ts`; `AccountArea` uses it; the header's "Sign in" link is gone and its
    padding is `pr-14`.
  - Tests: `npm test` 284 passed; lint, typecheck and build pass. Playwright on port 3100 with the
    owner's development test account: 92 passed, 15 skipped. In CI the signed-in tests skip.
  - Docs: `architecture.md`, `code-standards.md`, `ui-context.md`, the 1.1a and 1.1b specs' Notes.

  - The owner ran the browser tests (92 passed, 15 skipped) and `npm test` locally, and hand checks 6.1
    to 6.7 pass (2026-11-17).
  - Committed to `development` as `4f1d005` at the owner's request; CI run 44060161743 passed (all
    three jobs) on 2026-11-17.

  - Production checks passed on 2026-11-19 after pull request #5 (`c335788`): 6.1 to 6.6.

- **Unit 1.2b** (spec approved 2026-11-18: A, standalone pages now; B, the alternative, no on-demand
  error route; C, show the reference). Done:
  - `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx`, on `components/status-page`
    (`StatusPage`, `ErrorStatus`, `errorDigest`); font definitions moved to `app/fonts.ts`.
  - Unmatched URLs answer `404` with `noindex` (confirmed on a production build); signed-out unknown app
    paths still go to sign-in first.
  - Tests: `npm test` 298 passed (14 new, in `tests/unit/status-pages.test.tsx`; Vitest now also picks up
    `.test.tsx`); lint, typecheck and build pass. Playwright on port 3100 with the test account: 104
    passed, 15 skipped (12 new, `tests/e2e/error-pages.spec.ts`).
  - The agent's temporary error check passed at both widths, light and dark; the temporary files were
    deleted and leave no trace.
  - Docs: `architecture.md`, `code-standards.md`, `ui-context.md`, the spec's Implementation Notes.

  - The owner's development hand checks 6.1 to 6.3 (404 page only) pass (2026-11-18).
  - Committed to `development` as `a8a0fc3` at the owner's request; CI run 44287078380 passed (all three
    jobs) on 2026-11-18.

  - Production checks passed on 2026-11-19 after pull request #5 (`c335788`): 6.1 and 6.2.

- **Unit 1.3** (spec approved 2026-11-18: A, failures return to `/sign-in` with a message; B, one Google
  client shared by both projects; C, owner-only for now; Facebook removed). The owner set up Google in
  both Supabase projects. Done:
  - `signInWithGoogle` (Server Action, React form-action shape, works without JavaScript),
    `app/auth/callback/route.ts`, `oauthRedirectUrl`, `GOOGLE_FAILED` and the safe provider-error logging.
  - The "or" divider and "Continue with Google" button on `/sign-in` and `/sign-up`
    (`components/auth/google-sign-in.tsx`, `google-logo.tsx`), with busy state and alert shared with the
    email form (`auth-form-status.tsx`). Both pages stay static; no Supabase code in the browser bundle.
  - Tests: `npm test` 355 passed (57 new); lint, typecheck and build pass. Playwright on port 3100 with
    the test account: 120 passed, 15 skipped (16 new, signed out, so they also run in CI).
  - Docs: `architecture.md`, `code-standards.md`, `ui-context.md`, the spec's Implementation Notes.

  - The owner's development hand checks 6.1 to 6.5 pass (2026-11-18). The first check 6.6 failed: a
    non-test Google account signed in, because Google's Testing mode admits anyone when an app asks only
    for basic scopes. Decision C corrected: the owner turned off "Allow new users to sign up" in Supabase
    (development; Manual Task 3); check 6.6 revised. No code change.

  - The revised hand check 6.6 passes (2026-11-18): a Google account with no FinTrack account is sent
    back to `/sign-in`.

  - Auth UI aligned with the owner's reference (approved 2026-11-19; decisions: round icon-only Google
    button; keep the text wordmark; no "Full name" field or Terms checkbox; keep Confirm password):
    - The brand panel's welcome text and illustration form a centred column, and the auth column is
      wider (`max-w-sm`).
    - Sign-in heading "Welcome back!"; a friendlier sign-up subtitle; placeholders on every auth field;
      "Forgot password?" below the Password field (`FormField`'s `labelAside` became `footer`).
    - "or continue with" divider; the round Google button (`socialButtonClass` replaces
      `secondaryButtonClass`); centred sign-up and sign-in links.
    - Browser tests updated for the new heading and divider text, plus a round-button check. Lint,
      typecheck, `npm test` (355) and build pass; Playwright on port 3100: 120 passed, 15 skipped.
      Screenshots checked at 375, 1024 and 1440px in light and dark mode.
    - Docs: `ui-context.md` (Sign-In and Sign-Up), the 1.3 spec's UI amendment.

  - Brand panel picture (approved 2026-11-19; decisions: one-time animation on load, shadcn charts, two
    background chart cards):
    - shadcn `chart` added (`components/ui/chart.tsx`); `recharts` pinned at 3.8.0. Phase 5 reuses it.
    - `components/auth/auth-showcase.tsx`: a laptop with a mini dashboard in front of two chart cards,
      sample data, animated once on load, still with reduced motion. `auth-showcase-loader.tsx` loads it
      only at `md` and wider (phones never download Recharts), `aria-hidden` and `inert`.
      `auth-illustration.tsx` removed.
    - New browser test: the picture is decorative, never focusable, and not loaded on phones. Lint,
      typecheck, `npm test` (355) and build pass (`/sign-in` and `/sign-up` still static); Playwright on
      port 3100: 122 passed, 15 skipped. Screenshots checked at 768, 1024 and 1440px in light and dark
      mode, mid-animation and with reduced motion.
    - Docs: `ui-context.md` (Theme motion exception; Sign-In and Sign-Up left panel).

  - The agent reran every check after the owner's UI update (2026-11-19): lint, typecheck, build,
    `npm test` 355 passed, Playwright on port 3100 122 passed, 15 skipped. Committed to `development`
    at the owner's request on 2026-11-19, with `__pycache__/` added to `.gitignore`.

  - Committed as `73a9f21` and pushed to `development` on 2026-11-19. The owner deleted the second
    development user and turned off "Allow new users to sign up" (2026-11-19). The owner merges units
    1.1a to 1.3 into `main` next.

  - Production checks passed on 2026-11-19 after pull request #5 (`c335788`): 6.1, 6.3 and 6.4. The owner created the production account with Google while
    sign-ups were briefly on, then turned them off again. A password set by reset adds no `email`
    identity in Supabase, but email and password sign-in works.

## In Progress

- **Phase 4: units 4.1a, 4.1b and 4.2** (`context/feature-specs/phase-4/`). Complete and in production
  2026-12-15 (pull request #19, `06ae599`): the owner took the backup, applied
  `20261213003701_recurring_rules` with `migrate deploy` (the `prisma` string), ran the check query,
  merged `development` into `main`, and the production checks of all three specs passed, including the
  `recurring` schedule at 00:05 `Asia/Singapore`, the 401 refusal and a Run Schedule answering 200.

- **Unit 3.3: conversion and consolidated totals** (`context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md`;
  approved 2026-12-10: F, active accounts only; A to E and G as recommended; a Profile toggle was asked for and
  withdrawn the same day). Complete and in production 2026-12-10 (`9f0ad01`):
  - `decimal.js` 10.6.0 (MIT, no dependencies) in `lib/money/convert.ts`; the rate rules in `lib/fx/rates.ts`;
    the figures in `lib/fx/conversion.ts`; two read-only lookups in `lib/db/fx-rates.ts` (they read the
    primary key's index backwards: checked with `EXPLAIN ANALYZE` on development, about 11 ms);
    `sumHistory` in `lib/db/history.ts`.
  - The Accounts total (active accounts), the converted line on an account's and a transaction's page, and
    the history's totals.
  - Tests: `npm test` 1,264 passed (55 new); `npm run test:db` 127 passed (10 new, including `sumHistory`'s
    cross-user test and the unchanged-data test for success criterion 4) on a throwaway local Postgres 17 in
    UTC (deleted); lint, typecheck and build pass; Playwright 182 passed, 27 skipped, with the new
    `conversion.spec.ts` and the `conversion-currency` project.
  - Development's rates refreshed by running the sync locally (Question G): 29 rows, latest 2026-12-09.
  - No migration and no schema change, so no production backup or `migrate deploy` for this unit.
  - Owner's hand checks on development passed; CI passed; merged into `main`; the owner's production checks
    (spec, step 7) passed (2026-12-10). This completes Phase 3.

- **Unit 3.2: daily exchange rate sync into `fx_rates`** (`context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md`;
  approved 2026-12-09: A, rates from 2025-01-01; B to F as recommended; the go to build the same day). Done:
  - Step 1 (2026-12-09):
    - Every ECB publication since 2024-12-31 has all 29 quotes, and a range from 2025-01-01 (a holiday)
      starts with 2024-12-31.
    - Range answers are cached for up to a day (`max-age=86400`), and Frankfurter doesn't document when it
      takes in the ECB's rates. The catch-up covers both.
    - Vercel Schedules are still in beta; path targets send the Bearer secret and aren't retried; Hobby
      allows 300 seconds. Next.js 16 allows `maxDuration` with Cache Components.
  - Migration `20261209041458_fx_rates` (natural primary key, five checks, RLS), applied to development
    with `migrate dev` (`prisma generate` run by hand). A `--create-only` drift check came out empty and was
    removed. Development check: owner `prisma`, RLS on and not forced, grants for `prisma` only, no
    policies, the six constraints.
  - `lib/db/fx-rates.ts`, `lib/fx/sync.ts`, `app/api/cron/fx-rates/route.ts`; the `fx-rates` schedule
    (06:00 `Asia/Singapore`) in `vercel.json`. No new env variable or dependency.
  - Tests:
    - `npm test` 1,209 passed (29 new: `fx-sync`, `cron-fx-rates-route`); lint, typecheck and build pass
      (`/api/cron/fx-rates` dynamic).
    - The database tests (117, including the new `fx-rates.test.ts` and the RLS check) pass on a
      throwaway local Postgres 17 in the scratchpad (UTC, since deleted).
  - Local end-to-end on development (Question F), with a throwaway secret:
    - 401 without the secret, 405 for `GET`.
    - The first run inserted 14,384 rows (2024-12-31 to 2026-12-08) in 2 requests and 11 seconds, and the
      backfill was complete. The second run inserted 0.
    - Development's `fx_rates` is 1.7 MB.
  - Docs: `architecture.md`, `code-standards.md`, the spec's Implementation Notes.
  - Committed as `b3aa82c` on `development`; CI passed. The owner took the production backup, applied the
    migration with `migrate deploy` (check query and Security Advisor as expected) and merged into `main`
    with 3.1 (2026-12-09).
  - Production: the route answers 401 without the secret (`Cache-Control: no-store`, 2026-12-09).
  - Run Schedule (2026-12-09 07:13 UTC): 200 in 10.9 s; `inserted 14384, requests 2, missing quotes 0,
    latest 2026-12-08, backfill done`. Complete.

- **Unit 3.1: exchange rate provider interface and Frankfurter adapter**
  (`context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md`; approved with the recommended answers
  to Questions A to E, and the go given, on 2026-12-05). Done:
  - Step 1 (live, 2026-12-05): v2 with `providers=ecb` gives the same 30 currencies; dates before 1999, in
    the future, or an empty range answer `200` with `[]` (not `404`, as v1 did), handled as `no-rates`;
    25 December 2025 answers 24 December; Node 24 passes the reviver's source text.
  - `lib/fx/provider.ts`, `exact-json.ts`, `frankfurter.ts`, `index.ts`; the comment in
    `lib/money/currencies.ts`. No table, route, schedule, env variable or dependency.
  - Found while testing: the first exact-number reader turned numbers into strings, so a rate sent as a
    JSON string would have passed; numbers now come back as `ExactNumber`, and the schema requires one.
  - Tests: `fx-provider`, `fx-exact-json`, `fx-frankfurter` (83 new, with recorded answers in
    `tests/unit/fixtures/frankfurter/`). `npm test` 1,180 passed; lint, typecheck and build pass. A one-off
    live check of the real adapter (a temporary test file, deleted) fetched 29 rates.
  - Docs: `architecture.md`, `code-standards.md`, the spec's Implementation Notes.
  - Committed as `7dc83bb` and pushed to `development`; CI passed (owner, 2026-12-08). No production step:
    nothing calls the adapter until 3.2. It reaches `main` with a later pull request. Complete.

- **Unit 2.6: transaction history with filters** (`context/feature-specs/phase-2/2.6-transaction-history-filters.md`;
  approved with all recommended answers, A to I, and the go given on 2026-12-02). Done:
  - Step 1: the installed Next.js docs match the spec; a read-only `EXPLAIN` on development (random user
    ID, no data read) showed every part of the history query on a `user_id`-led index, so no migration.
  - `lib/db/history.ts` (`listHistory`), `getTransactionViews`, `getTransferViews`, `listFilterAccounts`,
    `listTags`; `lib/validation/history.ts`, `lib/history/params.ts`, `lib/history/presets.ts`; the page,
    `history-filters.tsx`, `history-pager.tsx`, `history-text.ts`; View transactions on the account page.
    `lib/activity/recent.ts` and `listRecentTransactions`/`listRecentTransfers` removed.
  - Found while building: Prisma sets `created_at` per row in the client, so a fee was entered a few ms
    after its transfer and sorted above it (2.5's merge had the same flaw). A fee now sorts by its
    transfer's entry time.
  - Tests: new unit, render and database tests (`tests/db/history.test.ts` with cross-user checks) and
    `tests/e2e/history.spec.ts` ("E2H"). Unit (1,039), lint, typecheck and build pass; the database tests
    (89) pass on a throwaway local Postgres 17 in the session's scratchpad (as CI's); the history
    Playwright spec passes against development.
  - Parallel Playwright failures and the server `TypeError` (2026-12-02), found and fixed. The code before
    2.6 passed the full parallel suite; 2.6 failed 4 saving tests per run (status-message timeouts) and
    logged `Cannot read properties of null (reading 'id')`. Cause: Prisma reads each relation with its own
    statement (no relation joins; confirmed by logging the SQL on a throwaway local Postgres), so a
    transaction read while another request deleted its account with its history came back with
    `account: null`, and a tag deleted in between with `tag: null`. The list's render threw, so the save's
    refresh never landed and its status never showed. The race predates 2.6; the E2H spec's heavy use of
    `/transactions` beside other files' clean-ups made it frequent. Fixed in `lib/db/transactions.ts`
    (such a transaction reads as missing, such a tag is skipped) and `lib/db/history.ts` (a side whose
    account vanished has no row). `transfers.spec.ts` now names its own account when clicking "Sent to a
    deleted account". Two full parallel runs then passed (172 passed, 0 failed, no server error).
  - Step 6: UI UX Pro Max review (Clear filters made 44px tall on phones) and screenshots at 375, 768,
    1024 and 1440, light and dark; the filter grid became two columns from `md`, three from `lg`.
    Screenshots deleted.
  - Docs: `architecture.md`, `code-standards.md`, `ui-context.md`.
  - The list reads the history in parallel with its lists when the address holds no ID (one round trip
    fewer).
  - Filters sheet (owner's UI change of 2026-12-02): the panel above the list became a small Filters button
    on the result line's right, at every width, opening a sheet from the right (`history-filters.tsx`,
    `history-filter-form.tsx`). Its Back entry keeps the filters changed while it is open: `keepAddress` in
    `useCloseOnBack`, `dialog-history.ts` and `instrumentation-client.ts` (before Next.js's router, whose
    popstate listener otherwise runs first). No-JavaScript filter form dropped. Unit (1,044), lint,
    typecheck and build pass; screenshots at 375, 768 and 1440 checked.
  - UI UX Pro Max review of the Filters sheet (2026-12-02), fixed: Close 28px → 44px on phones; the result
    announced twice while open (Radix doesn't hide live regions, so the page's line is live only while the
    sheet is closed); the fixed header and footer left 94px for the fields at 400% zoom (short screens now
    scroll as a whole); dates cut off at 200% text (the 48px strip no longer grows with it); exit faster than
    entry; loading shown in the sheet; "active" read after the count; Search's phone key. Full parallel
    Playwright (desktop, phone) 172 passed before the last fix (the strip), then history and navigation
    specs again; unit (1,044), lint, typecheck and build pass.
  - The owner's hand checks 8.1 to 8.12 passed on development (1 and 12 as changed in the spec's Notes), and
    the go to commit was given (2026-12-02). Committed as `38ce925`; CI passed on `development` (run
    46905408681, all three jobs) and on the pull request. The owner merged pull request #14 (`89d5f02`);
    CI passed on `main`. Production checks 8.1, 8.3, 8.5, 8.7 and 8.10 passed (2026-12-02): complete.

- **Unit 2.5: transfers between accounts** (`context/feature-specs/phase-2/2.5-transfers.md`; spec approved and
  the go given on 2026-12-01, with the owner's answers A to H and F1 to F4). Done:
  - Step 1 checks on development (rolled-back probes, no rows left): a null side passes its composite key
    (`MATCH SIMPLE`); each refusal names its own constraint (both side keys, the fee key, the unique fee
    index, every check); a transfer blocks its account's currency change and delete; the partial name
    index lets a deleted account's name be reused.
  - Migration `20261201030209_transfers` (generated with `migrate diff`, hand-added RLS, eight checks,
    `transactions_transfer_fee_is_expense`, and `accounts_user_id_name_key` recreated `WHERE deleted_at
    IS NULL`), applied to development with `migrate dev`, `prisma generate` by hand; a `--create-only`
    check came out empty (no drift) and was removed. Development check: eight tables, owner `prisma`, RLS
    on and not forced, grants for `prisma` only, no policies, the expected constraints.
  - `lib/validation/transfer.ts`, `lib/db/transfers.ts`, `lib/activity/recent.ts`; the fee helpers and
    filters in `lib/db/transactions.ts`; balances with transfers and the new delete (hide or delete with
    history, name always typed) in `lib/db/accounts.ts`; the transfer actions and the new account delete
    input.
  - UI: the Add dialog's three tabs carrying the draft, the transfer form, two rows per transfer, the
    transfer page with Edit and Delete, the fee's page with View transfer, "(deleted)" wording, the new
    account delete dialog. An edited transaction on a deleted account keeps it in its Account select.
  - Tests: `npm test` 975 passed (unit tests for validation, actions, wording, the merge and the pages);
    lint, typecheck and build pass. Playwright on port 3100, the full suite: 170 passed (one earlier run
    had a one-off server error on the phone run of the Transactions list while other tests saved on the
    same account; it didn't come back in the next full run). The new `tests/db/transfers.test.ts` and the
    updated database tests typecheck but run only in CI's `db` job, on the next push.
  - Found while testing: (1) the e2e clean-up would have hidden test accounts instead of deleting them
    (the box is unticked by default); `deleteAccounts` now ticks it; (2) both tab forms are in the
    document, so e2e label lookups for Amount and Date are scoped to visible fields; (3) a fee showed
    above its own transfer's rows (same entry time); the merge now puts it right after them.
  - UI review: UI UX Pro Max (native radios for the tabs, confirmation before deletes, success messages,
    44px targets on phones) and screenshots at 375, 768, 1024 and 1440px, light and dark, then deleted.
  - Development afterwards: the owner's 3 accounts and 1 transaction; no transfers, fees, hidden
    accounts or test data.
  - Owner's hand checks 8.1 to 8.9 passed on development. Committed as `8844824`; CI's `db` job caught
    three account expectations in `tests/db/accounts.test.ts` missing the new `deleted` field (fixed in
    `c6ac34b`), then CI passed. The owner backed up production and applied `20261201030209_transfers`,
    then merged pull request #13 (`43ad0f2`) on 2026-12-01. Production checks 8.1, 8.2, 8.3 and 8.6
    passed (2026-12-01): complete.

- **Unit 2.4: accounts and balances** (`context/feature-specs/phase-2/2.4-accounts.md`; spec approved and the go
  given on 2026-11-29, after the owner deleted the development transactions). Done:
  - Step 1 checks: a read-only count found 0 development transactions. A rolled-back probe on development
    showed `@prisma/adapter-pg` names the violated constraint on every P2003 and P2002
    (`meta.driverAdapterError.cause.constraint.index`), so no fallback read is needed; `::text` numerics
    come back as strings.
  - Migration `20261128223532_accounts` (generated with `migrate diff`, hand-added RLS, three checks and
    `accounts_user_id_name_key`; `transactions.account_id` `NOT NULL` with the composite foreign key on
    (`account_id`, `user_id`, `currency`)), applied to development and checked: seven tables, owner
    `prisma`, RLS on and not forced, grants for `prisma` only, no policies. Prisma 7's `migrate dev` didn't
    regenerate the client; `prisma generate` was run by hand.
  - `parseSignedAmountInput`, `lib/accounts/kinds.ts`, `lib/validation/account.ts`, `lib/db/accounts.ts`
    (balances in one `$queryRaw`), the two-way refusal in `lib/db/transactions.ts`, the account actions,
    the Accounts page and dialogs, the transaction form's Account field and New account, the list row's
    account.
  - Tests: `npm test` 889 passed; lint, typecheck and build pass; Playwright on port 3100: 160 passed,
    20 skipped (the full suite). The database tests (`tests/db/accounts.test.ts` and the updated
    transaction and category tests) typecheck but run only in CI's `db` job, on the next push.
  - Found while testing: (1) the New account dialog's account wasn't shown as chosen (the option didn't
    exist yet when it was selected; fixed with `flushSync`); (2) a row's menu clicked right after Archive
    or Restore opened in the row's old place (the status now shows with the refreshed list, and the menu is
    off meanwhile); (3) Vitest fails from Git Bash on Windows (drive-letter case), so it runs from
    PowerShell (code-standards.md → Testing).
  - UI review (UI UX Pro Max and screenshots at 375, 768, 1024 and 1440px, light and dark): dialog titles
    now keep clear of the close button; nothing else changed. Development holds no test data afterwards.
  - Small additions to the spec: an empty opening balance means zero; a `DELETE_FAILED` code for a failed
    delete.
  - Owner's hand checks 8.1 to 8.9 passed (2026-11-29).
  - Owner's UI changes (2026-11-29, approved before the build; details in the 2.4 spec → Notes → Owner's UI
    Changes): rows on Accounts and Transactions link to a new page per item (`/accounts/<id>`,
    `/transactions/<id>`) with Edit in a dialog, Archive or Restore for accounts, and Delete with a
    confirmation; the account rows' menu and the transaction edit page are gone (`/edit` redirects).
    Status messages hide after 6 seconds and clear on leaving the page; the stuck "Transaction added." came
    from `?done=` being removed behind Next.js's router and from Cache Components keeping left pages
    mounted. Found while testing: the Edit dialog's fields shared IDs with the hidden Add page's form
    (fixed: `edit-transaction-*`), and the new e2e clean-up helper missed its prefix (fixed; the 15 test
    accounts it left on the development test account were removed by the next run). Results: `npm test`
    902 passed; lint, typecheck and build pass; Playwright full suite 162 passed, 20 skipped, 1 timing
    failure in Profile's save test (unchanged code; passed alone).
  - Owner's UI change (2026-11-30): status messages are now a small pop-up in the lower right (across the
    bottom on phones) with a Dismiss button, gone after 6 seconds (`StatusToast`, no new dependency).
    `npm test` 906 passed; lint, typecheck and build pass; the accounts and transactions Playwright files
    pass (26 passed, 3 skipped).
  - Committed as `776b39d` and pushed to `development` (2026-11-30). CI's `db` job failed one test: the
    cross-user test expected user A's transaction to show its account as active after A had archived it
    (a test mistake; the data layer was right, and every cross-user check before it passed). Fixed in the
    follow-up commit.
  - The fix, `ef32f5d`, pushed to `development`: CI passed, all jobs (owner, 2026-11-30).
  - Manual Task 3 done by the owner (2026-11-30): backup, production's transactions deleted, `migrate
    deploy`, the check query and Security Advisor passed. Until `main` is merged, production's older app
    can't save a transaction.
  - Owner's UI change (2026-11-30): Add transaction opens a dialog on the list, as Add account does
    (`/transactions/new` redirects). Fixed while testing: "Transaction added." lost when the first
    transaction replaced the empty state; Escape in the Tags field closing the whole dialog. `npm test`
    907 passed; lint, typecheck, build pass; Playwright full suite 162 passed, 20 skipped. Not committed.
  - Owner's UI change (2026-12-01): on phones, sub-pages show a Back button in place of the breadcrumb
    (previous app page of the tab, else the parent list); the avatar sits in the top bar (a 36px circle in
    its 44px button); no breadcrumb on any page on phones; the back gesture closes the top dialog, which
    keeps its ✕. `npm test` 916 passed; lint, typecheck, build pass;
    Playwright full suite 165 passed, 23 skipped.
  - Both UI changes (the Add dialog and the phone navigation) committed as `7039a4a` and pushed to
    `development` (2026-12-01); CI passed.
  - Merged into `main` with pull request #12 (`823e2fa`); production checks 8.1, 8.2, 8.3 and 8.6 pass
    (owner, 2026-12-01). Complete.

- **Unit 2.3: categories and tags** (`context/feature-specs/phase-2/2.3-categories-and-tags.md`; spec approved and
  the go given on 2026-11-27, with the recommended answers to Questions A to F). Done:
  - Migration `20261127115351_categories_tags` (`categories`, `tags`, `transaction_tags` with RLS on, two
    name checks, two `lower(name)` unique indexes; `transactions.category_id` with the composite foreign key
    on (`category_id`, `user_id`, `type`)), applied to development and checked: owner `prisma`, grants for
    `prisma` only, no policies.
  - `lib/categories/starter.ts`, `lib/db/categories.ts` (starter set seeded on first read), `lib/db/tags.ts`,
    `lib/db/transactions.ts` (saves with tags in one database transaction; the foreign key refuses another
    user's or the other type's category), the schema's `categoryId` and `tags`, the actions' field error.
  - The Category and Tags fields, the list row's category.
  - Found and fixed on the way: a unit 2.2 bug (in production now): a form reopened by a link showed its
    state from an earlier visit (Cache Components keep visited routes mounted); each server render now gives
    the form a fresh key. Saves were cut to a few round trips (about 300ms each from a laptop).
  - Tests: `npm test` 765 passed (38 new); lint, typecheck and build pass. Playwright on port 3100 with the
    test account: 152 passed, 18 skipped (3 new). The cross-user database test
    (`tests/db/categories-tags.test.ts`) runs on CI's `db` job at the first push.
  - Screenshots at 375 to 1440px, light and dark, checked and deleted; the test account has no transactions
    or tags left.
  - Docs: `architecture.md`, `code-standards.md`, `ui-context.md`, the spec's Implementation Notes.
  - The owner's hand checks 8.1 to 8.8 passed (2026-11-27), with three UI changes asked for and made: FinTrack's
    own tag suggestion list in place of the native `<datalist>`, Save changes disabled while nothing changed,
    and 14px field text on phones (every form) with `IosInputZoomGuard` stopping iOS's focus zoom. `npm test`
    769 passed; lint, typecheck and build pass; Playwright on port 3100: 152 passed, 18 skipped.
  - Committed as `5140f56` and pushed to `development` on 2026-11-27; CI passed, including the `db` job's
    cross-user tests. The owner took the production backup and applied the `categories_tags` migration
    (Manual Task 2), merged into `main` with pull request #10 (`50b4d9e`), and production checks 8.1, 8.2,
    8.4 and 8.7 passed (2026-11-27). Complete; this also fixed the 2.2 stale-form bug in production.

- **Unit 2.2: transaction create, edit and delete**
  (`context/feature-specs/phase-2/2.2-transaction-create-edit-delete.md`; spec approved 2026-11-27 with the
  recommended answers to Questions A to F). Done:
  - Migration `20261127075326_transactions` (enum `transaction_type`; `transactions` with RLS on and three
    checks), applied to development; owner `prisma`, grants for `prisma` only, no policies.
  - `lib/validation/transaction.ts` (every field error in one submit, through Zod's `when`),
    `lib/db/transactions.ts` (every query by `id` and `user_id`), `lib/actions/result.ts` (shared by
    `updateProfile`, unchanged in behaviour), and the three actions in `app/(app)/transactions/actions.ts`.
  - `/transactions` (the 50 most recent, empty state, status line), `/transactions/new`,
    `/transactions/[id]/edit` (form, delete dialog), `components/transactions/*`; `PageHeader`'s `parent`
    breadcrumb; the in-shell `app/(app)/not-found.tsx` and `error.tsx` (closes the Phase 1 follow-up).
  - Two shell fixes found on the way: the sidebar's active link behind `Suspense` (the build failed on the
    first dynamic page), and `min-w-0` on the content area (long text widened pages at 768 and 1024px).
  - Tests: `npm test` 727 passed (68 new); lint, typecheck and build pass. Playwright on port 3100 with the
    test account: 149 passed, 17 skipped (13 new). The cross-user database test
    (`tests/db/transactions.test.ts`) runs on CI's `db` job at the first push.
  - Screenshots at 375 to 1440px, light and dark, checked and deleted; the test account has no
    transactions left.
  - Docs: `architecture.md`, `code-standards.md`, `ui-context.md`, the spec's Implementation Notes.
  - Development hand checks 8.1 to 8.8 passed (owner, 2026-11-27); committed and pushed to `development`.
  - CI passed on `development`, including the first `db` run of the cross-user test.
  - Production backup taken and the `transactions` migration applied by the owner before the merge
    (2026-11-27); owner, grants, RLS, constraints and Security Advisor checked.
  - Merged into `main` with pull request #9 (`46bb974`), which also brought unit 2.1; CI passed.
  - Production checks 8.1, 8.2, 8.4 and 8.6 pass (2026-11-27). Complete.

- **Unit 2.1: money module, with amount and currency fields**
  (`context/feature-specs/phase-2/2.1-money-module-amount-currency-fields.md`; spec approved 2026-11-27 with the
  recommended answers to Questions A to E). Done:
  - `lib/money/currencies.ts` gains each currency's decimal places (0 for HUF, IDR, ISK, JPY and KRW, 2
    for the rest); `lib/money/amount.ts` (`parseAmountInput`, `isCanonicalAmount`; string work only) and
    `lib/money/format.ts` (`formatMoney` with a fixed `en-US` locale and `Intl`'s symbols,
    `amountPlaceholder`).
  - `lib/validation/money.ts` (`currencySchema`, `moneySchema`, `moneyShape`, `withCanonicalAmount`); the
    Profile schema reuses `currencySchema`.
  - `components/money/money-fields.tsx` (Amount and Currency, render-tested; first page and browser test
    in unit 2.2); the select style moved to `components/auth/styles.ts` (`selectClass`), and the Profile
    form is unchanged to look at.
  - No new dependency; no database, proxy, auth, cron, `vercel.json` or env change.
  - Tests: `npm test` 659 passed (128 new); lint, typecheck and build pass. Playwright on port 3100 with
    the test account: 136 passed, 16 skipped (unchanged). The temporary visual check (375, 768 and
    1440px, light and dark) passed and was deleted.
  - Docs: `architecture.md` (`lib/money`, `components/money`, invariant 1's canonical string),
    `code-standards.md`, `ui-context.md`, the spec's Implementation Notes.
  - Committed as `b796a42` and pushed to `development`; CI run 45938676677 passed (all three jobs) on
    2026-11-27. No hand checks (they start with unit 2.2's form). Complete. Reached `main` with pull
    request #9 (2026-11-27).

- **Unit 1.5: profile and preferred currency** (`context/feature-specs/phase-1/1.5-profile-and-preferred-currency.md`;
  spec approved 2026-11-25 with the recommended answers to Questions A to E). Done:
  - The first application table, `profiles` (migration `20261124193102_profiles`: RLS on, two format
    checks), applied to development; owner `prisma`, grants for `prisma` only, RLS on and not forced, no
    policies.
  - `lib/money/currencies.ts` (Frankfurter's 30 codes, checked 2026-11-25: BGN is gone), `lib/db/profiles.ts`,
    `lib/validation/profile.ts`, `updateProfile`; the `/profile` page; the account menu's name and initial,
    falling back to the email if the read fails. shadcn `native-select` added with the CLI.
  - Tests: `npm test` 531 passed (51 new); lint, typecheck and build pass (`/profile` a partial prerender).
    Playwright on port 3100 with the test account: 136 passed, 16 skipped (4 new). The cross-user
    database test (`tests/db/profiles.test.ts`) runs on CI's `db` job at the first push.
  - Found while testing: clearing the name couldn't be saved (the form sends `null`, which the action's
    schema refused); fixed, with tests.
  - Docs: `architecture.md`, `code-standards.md` (schema conventions), `ui-context.md`, the spec's
    Implementation Notes.
  - The owner's development hand checks 7.1 to 7.6 pass (2026-11-25).
  - Production backup taken and the `profiles` migration applied by the owner (2026-11-25); owner, grants,
    RLS and constraints as expected. Security Advisor's only Warning is the known leaked-password one
    (paid plan only).
  - Committed as `175a669`; CI green on `development` (including the first `db` run of the cross-user
    test); merged into `main` with pull request #8 (2026-11-26).
  - Production checks 7.1 to 7.3 pass (2026-11-27). Complete.

- **Unit 1.4: authenticator-app 2FA** (`context/feature-specs/phase-1/1.4-authenticator-app-2fa.md`; spec
  approved 2026-11-23 with the recommended answers to Questions A to F). Done:
  - `lib/auth/assurance.ts` (session states `signed-out`, `needs-2fa`, `signed-in`; factors read from
    Supabase, failing closed); the proxy, `routeDecision`, `requireUser()`, new `getSignedInUser()`,
    `getSessionStatus()` and `getTwoFactorStatus()`; `twoFactorPath`, `safeTwoFactorNext`.
  - `signIn` and `/auth/callback` go to `/two-factor` with 2FA on; `verifyTwoFactor`; `updatePassword`
    refuses `needs-2fa`. The `/two-factor` page (static).
  - `/settings` with the Security section: set up (QR code, setup key, code), cancel, turn off with a
    current code (`app/(app)/settings/actions.ts`, `components/settings/*`); shadcn `dialog` added.
  - Tests: `npm test` 480 passed (110 new); lint, typecheck and build pass. Playwright on port 3100 with
    the test account: 131 passed, 15 skipped (9 new, including the real 2FA flow on the
    development account, local only).
  - Found while building: verifying a factor signs out the user's other sessions (Supabase), so hand
    check 7.5 now expects `/sign-in`; Supabase's QR SVG has an XML header and comment (fixed).
  - Docs: `architecture.md`, `code-standards.md`, `ui-context.md`, the spec's Implementation Notes.

  - The owner's development hand checks 7.1 to 7.9 pass (2026-11-23).
  - After the hand checks: one development test account for every e2e test (the owner's own account is
    for hand checks); the Settings look tightened, and `ui-context.md` now has an app-wide two-size
    radius scale (owner's approval, 2026-11-24).
  - Committed as `e501f07` and pushed to `development`; pull request #7 merged it into `main` as
    `134857a`, and CI passed (2026-11-24).
  - Production checks 7.1, 7.2, 7.3, 7.5 and 7.6 pass, with the setup key saved (2026-11-24). The owner's
    local Playwright run with the one test account passes. Complete.

- **`Secure` on the Supabase session cookies** (found by 1.1a check 8 on production, 2026-11-19; fixed
  the same day without a separate spec, owner's decision). `@supabase/ssr`'s default cookie options have
  no `secure`. New `lib/auth/cookie-options.ts` (`sessionCookieOptions`): `Secure` when the request came
  over HTTPS. `lib/auth/server.ts` and `lib/auth/proxy-session.ts` pass it as `cookieOptions`.
  - Tests: `tests/unit/session-cookie-options.test.ts` (15 new); `npm test` 370 passed; lint, typecheck
    and build pass; Playwright on port 3100: 122 passed, 15 skipped (signed-in tests still work over
    plain `http://localhost`).
  - Docs: `architecture.md` (Session cookie flags), `code-standards.md` (Auth), the 1.1a and 1.3 specs'
    Production Results.

  - Committed as `a99ec90`, pushed to `development`, and merged into `main` (2026-11-19). On production,
    after signing in again, the `sb-…-auth-token` cookie shows `Secure` and `SameSite=Lax`. Complete.

- **Pause check (unit 0.7 follow-up): done 2026-11-23.** The owner reported that the scheduled
  `heartbeat` ran and production is still active, not paused, after 8 daily runs (from 2026-11-16). So a
  daily `SELECT 1` counts as enough activity for now. If a pause or a warning email ever appears, restore
  the project and open a small unit to make the heartbeat more realistic or more frequent.

## Next Up

Before Phase 0:

- [x] Owner installs the UI UX Pro Max skill.
- [x] Refine `ui-context.md` with the skill and the owner's reference images.
- [x] Owner gives the go signal for Phase 0.

### Release 1: Core Features

**Phase 0: Foundation**

- [x] Theme tokens, fonts and metadata cleanup in `app/`
- [x] shadcn/ui setup and responsive app shell
- [x] Supabase development and production projects, Prisma setup and connection strings
- [x] First migration with RLS; confirm the Prisma role's RLS behavior
- [x] Vitest, Playwright, lint and build in CI
- [x] Vercel deployment and a daily scheduled route protected by `CRON_SECRET`
- [x] Documented `pg_dump` routine; confirm backup and project-pause behavior (pause check passed 2026-11-23)

Phase 0 follow-ups for Phase 2 (from unit 0.7):

- [x] A Storage backup routine for receipts. Database dumps don't include Storage files. (Unit 2.7:
      `supabase/backup-receipts.sh`, rehearsed on development 2026-12-03.)
- [x] A full restore drill, into the development project or a throwaway local Postgres 17 server. (Unit 2.7:
      `supabase/restore-drill.sh`, passed on development 2026-12-04; the first production drill is Manual
      Task 7.)
- [x] Decide on a second, off-machine copy of the backups: none (owner's decision, 2026-12-03).

**Phase 1: Auth and profiles**

- [x] Email sign-up, log-in, log-out and password reset (unit 1.1a: complete 2026-11-19)
- [x] Reset link works again in the same browser until the password changes or 1 hour passes (unit
      1.1b, `context/feature-specs/phase-1/1.1b-reset-link-reclick.md`: complete 2026-11-19)
- [x] Route protection through `proxy.ts`, plus server-side session helpers (unit 1.2a,
      `context/feature-specs/phase-1/1.2a-route-protection-session-helpers.md`: complete 2026-11-19)
- [x] Custom 404 and 500 error pages (unit 1.2b, `context/feature-specs/phase-1/1.2b-http-error-pages.md`: complete
      2026-11-19)
- [x] Google sign-in (unit 1.3, `context/feature-specs/phase-1/1.3-google-sign-in.md`: complete 2026-11-19)
- [x] `Secure` flag on the Supabase session cookies (follow-up from 1.1a check 8: in production,
      checked 2026-11-19)
- [x] Authenticator-app 2FA, enforced for every sign-in method (unit 1.4,
      `context/feature-specs/phase-1/1.4-authenticator-app-2fa.md`: complete 2026-11-24)
- [x] Profile with preferred currency (unit 1.5, `context/feature-specs/phase-1/1.5-profile-and-preferred-currency.md`:
      complete 2026-11-27). Notification preferences moved to Phase 6
      (owner's decision on 2026-11-25, Question A).

Phase 1 follow-up for Phase 2 (from unit 1.2b):

- [x] Add `app/(app)/error.tsx` and `app/(app)/not-found.tsx` with the first data page, reusing
      `components/status-page` inside the app shell (unit 2.2, 2026-11-27).

**Phase 2: Transactions**

- [x] Money module, with amount and currency fields (unit 2.1,
      `context/feature-specs/phase-2/2.1-money-module-amount-currency-fields.md`: complete 2026-11-27, in
      production)
- [x] Transaction create, edit and delete (unit 2.2, `context/feature-specs/phase-2/2.2-transaction-create-edit-delete.md`:
      complete 2026-11-27, in production)
- [x] Categories and tags (unit 2.3, `context/feature-specs/phase-2/2.3-categories-and-tags.md`: complete
      2026-11-27, in production)
- [x] Accounts and balances: each transaction's account, each account's balance (unit 2.4, added by
      the owner on 2026-11-27; `context/feature-specs/phase-2/2.4-accounts.md`: complete 2026-12-01, in
      production)
- [x] Transfers between the user's own accounts (unit 2.5, added by the owner on 2026-11-28, 2.4 spec
      Question G; `context/feature-specs/phase-2/2.5-transfers.md`: complete 2026-12-01, in production)
- [x] Transaction history with date, category, tag and account filters, showing transfers (unit 2.6,
      `context/feature-specs/phase-2/2.6-transaction-history-filters.md`: complete 2026-12-02, in
      production)
- [x] Receipt attachments in private storage, on incomes, expenses and transfers, with receipt backups
      and a full restore drill (unit 2.7, notes dropped 2026-12-03;
      `context/feature-specs/phase-2/2.7-receipt-attachments.md`: complete 2026-12-04, in
      production; production drill passed)

**Phase 3: Multi-currency**

- [x] Exchange rate provider interface and Frankfurter adapter (unit 3.1,
      `context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md`: complete 2026-12-08, on
      `development`)
- [x] Daily rate sync into `fx_rates` (unit 3.2, `context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md`:
      complete and in production 2026-12-09)
- [x] Conversion and consolidated totals, with the rate date in the UI (unit 3.3,
      `context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md`: complete and in production
      2026-12-10)

**Phase 4: Recurring transactions**

- [x] Recurring rule create, edit, pause and delete (unit 4.1a,
      `context/feature-specs/phase-4/4.1a-recurring-rules.md`: built on development 2026-12-13; the migration
      `20261213003701_recurring_rules` is applied to development only. 1,325 unit tests, 147 database tests on a
      throwaway local Postgres, the Playwright recurring spec ("E2U"), lint, typecheck and build pass. The
      owner's hand checks passed; committed 2026-12-13 and pushed with 4.1b; CI passed; complete and in
      production 2026-12-15)
- [x] Repeat option in Add transaction; archiving pauses an account's rules, deleting deletes them (unit 4.1b,
      `context/feature-specs/phase-4/4.1b-repeat-option-account-rules.md`: built on development 2026-12-13, no
      migration. 1,346 unit tests, 156 database tests on a throwaway local Postgres, the Playwright recurring
      spec, lint, typecheck and build pass. The owner's hand checks passed; committed and pushed 2026-12-14; CI passed; complete
      and in production 2026-12-15)
- [x] Idempotent daily posting job (unit 4.2,
      `context/feature-specs/phase-4/4.2-daily-recurring-posting.md`: approved and built on development
      2026-12-14, no migration. 1,380 unit tests, 166 database tests on a throwaway local Postgres (including
      two runs at once and the cross-user test), the Playwright recurring spec, lint, typecheck and build
      pass. The owner's hand checks passed; the local run against development added 1 entry and a second
      run added 0 (2026-12-15); committed and pushed 2026-12-15; CI passed; complete and in production
      2026-12-15)

**Phase 5: Dashboard**

- [x] Summary metrics for income, expenses, savings and investments (unit 5.1,
      `context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md`: Month / Year / All time with month and
      year dropdowns; in production 2026-12-23, pull request #20)
- [x] Category and asset charts (unit 5.2, `context/feature-specs/phase-5/5.2-category-and-asset-charts.md`:
      Income and Expenses category tables, the labelled Assets by account ring; in production 2026-12-23, pull
      request #20)
- [x] Spending and income trend charts (unit 5.3,
      `context/feature-specs/phase-5/5.3-spending-and-income-trends.md`: the Trends line chart with a table
      alternative; rate lines and dates removed app-wide, rates named on the Profile page; in production
      2026-12-24, pull request #21)

**Phase 6: Budgets and alerts**

- [x] Budget create, edit and delete, with usage indicators (unit 6.1,
      `context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md`: spec answered and built on
      `development` 2026-12-24, hand checks passed 2026-12-25; committed `235a669`; complete and in production 2026-12-26, pull request #22, `a9e2066`)
- [x] Notifications table and in-app notification center (unit 6.2,
      `context/feature-specs/phase-6/6.2-notifications-and-notification-center.md`: built on `development`
      2026-12-26, hand checks passed and committed 2026-12-27; complete and in production 2026-12-29, pull request #23)
- [x] Budget alerts and significant-transaction alerts, with the notification preferences (moved from
      Phase 1 by unit 1.5: which alerts are on, and the significant-transaction amount) (unit 6.3,
      `context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md`: built on `development`
      2026-12-27, hand checks passed and committed 2026-12-29; complete and in production 2026-12-29, pull request #23)
- [ ] Monthly budgets, the total budget and the year chart (unit 6.5,
      `context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md`: built on `development` 2026-12-29, hand checks passed; waiting for the release)
- [ ] Budget summary on the dashboard (unit 6.4,
      `context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md`: built on `development`
      2026-12-29, waiting for the owner's hand checks)

**Phase 7: Goals**

- [ ] Goals with targets, deadlines and progress bars
- [ ] Milestones
- [ ] Goal summary on the dashboard (its place is ready: the Breakdown's Goals card, right of Income)

**Phase 8: Reports**

- [ ] Spending, income source and trend reports
- [ ] Filters by date range, category and tag
- [ ] Income versus expense comparison
- [ ] CSV, Excel and PDF export

**Phase 9: Investments**

- [ ] Portfolio and investment transactions, with manual updates
- [ ] ROI, growth trends and performance summary
- [ ] Investment total on the dashboard

**Phase 10: Debts**

- [ ] Debts and payments, with balances, rates and due dates
- [ ] Avalanche and snowball payoff calculators

**Phase 11: Auto-categorization**

- [ ] User-defined rules
- [ ] Matching with earlier merchants or notes

**Phase 12: Security and privacy**

- [ ] Privacy settings
- [ ] Full data download and account deletion
- [ ] Security checklist and dependency scanning

### Release 2: Features to Add

- [ ] **Phase 13: Data portability** — Full data export, and CSV import with preview and
      duplicate detection
- [ ] **Phase 14: Customization** — Dashboard layout, custom categories, themes and regional
      formats
- [ ] **Phase 15: Mobile** — PWA and push notifications
- [ ] **Phase 16: Help center** — FAQs and tutorials
- [ ] **Phase 17: Bank linking** — Parked until a country is chosen
- [ ] **Phase 18: Tax** — Parked until a country is chosen

## Open Questions

**Before the relevant phase**

- Phase 2: Which currencies does the owner need? **Answered 2026-11-25 (unit 1.5, Question C):** the owner
  accepted Frankfurter's list (30 codes), which is what the Profile page offers; others would need manual
  rates or another provider.
- Phase 1: Schema naming conventions. **Decided 2026-11-25 (unit 1.5, Question D)**; recorded in
  `code-standards.md` → Prisma.
- Phase 2: Should a transaction record which account it used (cash, a debit card, a savings account)?
  **Decided 2026-11-27 (owner): yes, as unit 2.4, Accounts.** Still open, for its spec: a label on each
  transaction only, or also per-account balances and transfers between the user's own accounts; whether
  the account is required; and how it relates to Phase 10's credit-card debts. **Answered 2026-11-28 (2.4 spec,
  Questions A to F):** each account has a currency and a balance; transfers between the user's own accounts
  too (proposed as unit 2.5, Question G); the account is required, with "New account" in the transaction
  form; an Accounts page. Follow-ups answered the same day: a kind per account; a transaction is in its
  account's currency; no backfill (the owner deletes the existing transactions before the migration); an
  archived account can be deleted with its transactions; transfers are unit 2.5. Closed.
- Phase 3: Which decimal library does conversion use? Proposed: `decimal.js` (unit 2.1, Question B).
  **Answered 2026-12-10 (3.3, Question A): `decimal.js`.** Closed.
- Phase 3: Which rate applies to dates with no published rate? Proposed: the most recent
  earlier rate. **Answered 2026-12-10 (3.3, Question B): the latest earlier publication, at most 14 days
  older.** Closed.
- Phase 3, unit 3.2 (from unit 3.1): `fx_rates` stores EUR-based ECB rates only (decided, 3.1 Question B).
  Still open: the schedule's time (after about 16:00 CET; 00:30 `Asia/Singapore` or later), how far back
  to backfill (the user's earliest transaction, or 2000-01-01), and what to record when a quote is
  missing. **Answered 2026-12-09 (3.2 spec):** rates from 2025-01-01 (the owner's choice over 2000);
  daily at 06:00 `Asia/Singapore`; nothing recorded for a missing quote. Closed.
- Phase 3, unit 3.3 (from unit 3.2): how entries dated before 2025-01-01 show (they have no rate); the
  rule for a date with no publication (proposed: the most recent earlier rate); the oldest fallback rate
  allowed, so a long gap never silently uses a stale rate. **Answered 2026-12-10 (3.3, Questions B and C):**
  14 days at most; an entry with no rate says so, and totals leave it out and count it. Closed.
- Phase 4: Which frequencies do recurring rules support? Proposed: weekly, every two weeks,
  monthly and yearly. **Answered 2026-12-11 (4.1, Question A):** those four as presets, plus Custom every N days,
  weeks or months (1 to 99). Closed.
- Phase 6 (note from unit 4.2, not a question): entries the recurring job adds must trigger budget and
  significant-transaction alerts like any saved entry.
- Phase 6: Which budget periods are supported? Proposed: monthly. **Answered 2026-12-24 (6.1, Question A):
  monthly only**, by calendar month in `Asia/Singapore`. Closed.
- Phase 6: At what usage does "nearing a budget" begin? Proposed: 80%. **Answered 2026-12-24 (6.1, Question
  D):** each budget's own alert level, 1 to 100%, starting at 80%. Closed.
- Phase 6: What is the default significant-transaction amount? **Answered 2026-12-27 (6.3, Question B): none**; those
  alerts are off until the user enters an amount. Closed.
- Later (the owner's idea, 2026-12-26, not a question): a notification when the daily job adds a recurring entry. Not in
  6.2 or 6.3 until the owner asks (6.2 spec, Notes).
- Phase 9: Should investment prices ever come from a price feed? Default: manual entry only.
- Phase 12 (note from unit 2.3, not a question): account deletion must remove `transaction_tags`,
  `transactions`, `tags` and `categories` (in that order, for the foreign keys).
- Phase 14 (notes from unit 2.3): once categories can be deleted, stop re-seeding a user who deleted them
  all (the seed runs whenever a user has none); deleting a category needs `ON DELETE SET NULL (category_id)`,
  hand-added SQL, since the composite foreign key also holds `user_id` and `type`.
- Phase 12: What should privacy settings control, given that no data is shared with anyone?
- Phase 12: Should FinTrack open to other users? Today no one else can create an account: Supabase's
  "Allow new users to sign up" is off (unit 1.3), and Supabase's built-in email only sends to the Supabase
  team. Opening sign-up means turning that switch back on, ideally after a privacy policy page; Google's
  "Publish app" (brand verification optional) removes its testing notice. Opening email sign-up needs custom SMTP, which Resend can only provide with a verified
  domain (likely a paid domain), so it needs the owner's approval. Decide both together.
- Phases 17 and 18: Which country or region applies? This decides the bank provider and the
  tax rules.

## Architecture Decisions

- **Next.js Server Actions and Route Handlers as the backend:** No separate API server to run,
  and it meets the Functional Design's Node.js requirement.
- **Supabase for database, auth and files:** One free vendor covers all three, with free
  authenticator-app 2FA. Clerk's MFA appears to need a paid plan.
- **Prisma as the ORM:** The owner wants to practice with it. Complex reports use `$queryRaw`.
- **English only:** Owner's decision, so no translation layer. Regional formats still use
  `Intl`, because the docs ask for them and they cost almost nothing.
- **Personal project on free tiers:** Owner's decision. No paid plans, formal audits or Sentry.
- **In-app alerts first:** Resend needs a verified domain, which likely means buying one. Email
  alerts stay optional.
- **Daily exchange rates with the rate date shown:** Owner's decision. Free and fits Vercel
  Hobby's daily cron, though it doesn't meet the documents' literal "real-time" wording.
- **Rates in a dated table, with original amounts on transactions:** Changing the preferred
  currency never rewrites history.
- **TLS plus encryption at rest, not end-to-end encryption:** End-to-end encryption would stop
  the server computing reports, alerts and auto-categorization.
- **Email and Google sign-in only:** Owner's decision. Phone sign-in is out of scope, which also
  avoids SMS costs. Facebook was removed on 2026-11-18 (owner's decision, unit 1.3): Google covers the
  same need, and Facebook would have needed a Meta app plus a privacy policy and Meta's review to open
  it to anyone.
- **Responsive web and PWA, not a native app:** Meets the mobile and push requirements with one
  codebase.
- **Minimalist, monochrome theme based on the owner's reference images:** Owner's decision,
  recorded in `ui-context.md`. Slate and near-black replace the earlier teal accent draft. Dark mode
  is derived, as the references show light mode only.
- **Next's agent file settings are off:** Owner's decision. `agentRules` is `false` and
  `experimental.agentFeedback` is removed, so `next dev` doesn't re-create `AGENTS.md`.
- **Two free Supabase projects:** Owner's decision. Development takes `migrate dev` and test data,
  so production holds real data and only receives `migrate deploy`. Needs no Docker.
- **`.claude` is the only agent folder:** Owner's decision. Project instructions live in
  `CLAUDE.md`, and the UI UX Pro Max skill lives in `.claude/skills/ui-ux-pro-max`. Do not add
  `.agents/`. The Next.js docs rule from the starter's `AGENTS.md` is kept in `code-standards.md`.
- **shadcn variables point at FinTrack tokens:** One mapping block in `globals.css`, so dark mode
  follows the system with no second copy. shadcn's `--radius-*` overrides are removed, so Tailwind's
  radius classes keep their standard sizes.
- **`/dashboard` route, with `/` redirecting to it:** Matches the "Home / Dashboard" breadcrumb, and
  leaves `/` free for Phase 1's signed-out behavior.
- **Placeholder pages for every nav item:** No navigation link leads to a 404. Each feature's unit
  replaces its placeholder.
- **Text wordmark as the logo:** Until a logo file exists.
- **No sidebar state cookie:** Reading it would make every page dynamic under `cacheComponents`.
- **shadcn's `cn` package:** shadcn CLI 4.23 installs `cn` in place of `clsx` and `tailwind-merge`, and
  it was kept as generated.
- **Prisma 7.10.1, not Prisma 8:** Prisma 8 is still a release candidate, and the `prisma` npm `latest`
  tag points at `8.0.0-rc.33`. Upgrade in its own unit once Prisma 8 is stable.
- **Dedicated `prisma` database role with `BYPASSRLS`:** as Supabase's Prisma guide recommends. Its own
  password can be rotated without touching `postgres`.
- **Transaction pooler at runtime, session pooler for migrations:** Vercel functions are serverless, and
  the direct connection is IPv6-only on the free plan.
- **Development strings only in `.env.local`:** production strings live in Vercel and the owner's
  password manager, so no local command reaches production by accident.
- **`@next/env` loads env files for the Prisma CLI:** same files and precedence as `next dev`, and unit 0.5
  reuses it for Vitest. No `dotenv`.
- **Generated Prisma Client in `lib/db/generated/`:** keeps every Prisma import under `lib/db/`
  (invariant 3).
- **No `server-only` package:** Next.js 16 handles `import "server-only"` itself and ships its types.
- **First migration has no application table:** owner's decision. `init` only enables RLS on
  `_prisma_migrations`. `profiles` waits until Phase 1 defines its fields.
- **Supabase Data API off in both projects:** owner's decision on 2026-11-13. Only Prisma reads the
  database, so it removes unused surface behind RLS.
- **Owner applies production migrations by hand:** `migrate status`, then `migrate deploy`, with
  `DIRECT_URL` set for one command. The routine is in `architecture.md`. Vercel's build never runs
  migrations and has no `DIRECT_URL` (unit 0.6).

- **Database tests only on CI's throwaway Postgres 17:** owner's decision on 2026-11-15. No secrets in
  GitHub, Supabase data is never touched, and migrations are proven on an empty database. No local
  database tests; `tests/db/setup.ts` refuses Supabase hosts. Supabase's `anon`/`authenticated` grant
  checks stay manual (Security Advisor).
- **Public GitHub repository:** free, unlimited Actions minutes, so all CI jobs run on every push to
  `development` and `main`, on pull requests into `main`, and by hand.
- **Two Vitest projects (`unit`, `db`) and Chromium-only Playwright at desktop and phone width.**
- **`@types/node` 24:** matches the Node 24 runtime (`.nvmrc`), and Vitest 5 requires 22 or later.
- **Vercel Hobby, `main` to production, previews off:** owner's decision on 2026-11-15. Functions in
  `syd1` next to Supabase, Node 24 through `engines.node` (Vercel's default is now 26.x). No custom domain.
- **Vercel Schedules instead of Cron Jobs:** owner's decision on 2026-11-15. Cron Jobs are legacy;
  Schedules are in beta, so the route uses a plain path target with `CRON_SECRET` and depends on nothing
  beta. Private function targets are reconsidered in Phase 3.
- **One scheduled route per job, `POST` only:** the first is `heartbeat`, 03:00 `Asia/Singapore`, a
  read-only `SELECT 1`. Rates and recurring posting get their own schedules and times.
- **Constant-time `CRON_SECRET` check that fails closed:** `lib/cron/authorize.ts`.
- **Placeholder `DATABASE_URL` in CI builds:** `lib/db/client.ts` stays eager; nothing connects to it.
- **Manual `pg_dump` backups, not `supabase db dump`:** no Docker, and the client tools were already
  installed. The routine uses the `postgres` role over the session pooler, so the `auth` rows are
  included. It makes two files, each encrypted with `gpg` (AES-256) as it is written, stored outside the
  project folder (unit 0.7).
- **Backups monthly and before every production migration:** owner's decision on 2026-11-16. The lighter
  option; the worst case is about a month of re-entry. Keep 12 monthly backups. No off-machine copy yet.
- **No backups through CI or Vercel:** the repository is public with no secrets, and Vercel functions
  have no `pg_dump`.

- **Sign-in panel illustration:** owner's choice in unit 1.1a. A simple inline SVG line drawing (a rising
  line chart beside a small stack of coins), in `--text-on-inverse-muted`. Closes the open question.
- **Units 1.2 and 1.3 swapped; 1.1a to 1.3 reach production together:** owner's decision on
  2026-11-17. Unit 1.2 is now route protection (it was 1.3) and unit 1.3 is Google and Facebook sign-in
  (it was 1.2), so pages are protected before more sign-in methods arrive. Units 1.1a, 1.2 and 1.3 are
  built and pushed to `development` one at a time (CI on each push; `development` doesn't deploy), then
  merged into `main` in one pull request, followed by one production check session grouped by unit. The
  public site never shows sign-in without page protection. Each unit keeps its own commit, so a
  production failure points to its unit.
- **`/` is the entry point, by redirect (Option A):** owner's decision on 2026-11-17. Signed out, `/`
  goes to `/sign-in`; signed in, to `/dashboard`. The sign-in and sign-up pages keep their own URLs.
  Showing the sign-in form at `/` itself (Option B) was turned down: it would have reworked unit
  1.1a's pages and links for no change in what users can do.
- **Unit 1.2 renamed 1.2a; unit 1.2b added:** owner's decision on 2026-11-17. 1.2b adds custom 404 and
  500 pages as a separate small unit (error pages are UI, route protection is auth), released with
  units 1.1a to 1.3. 401 and 403 pages aren't planned: the proxy sends signed-out visitors to sign-in,
  and another user's record answers 404 so its existence isn't revealed. The spec file is now
  `context/feature-specs/phase-1/1.2a-route-protection-session-helpers.md`.
- **Standalone 404 and error pages; no on-demand error route:** owner's decisions on 2026-11-18 (unit
  1.2b, Questions A and B). The pages have no sidebar for now; Phase 2's first data page adds in-shell
  versions. Nothing that can crash a page ships, so the error page has render tests and the agent's
  one-off check, but no browser test. The error page shows the `digest` as a reference (Question C).
- **Signed-in browser tests use a development test account, local only:** owner's decision on
  2026-11-17 (unit 1.2a, Question B). `E2E_USER_EMAIL` and `E2E_USER_PASSWORD` live in `.env.local`
  only, never in Vercel or GitHub; CI skips the signed-in tests. Revisited in unit 1.4: kept, with no
  local stack in CI, plus a second local-only account for the 2FA flow.
- **Google sign-in through a Server Action and `/auth/callback`; owner-only for now:** owner's decisions
  on 2026-11-18 (unit 1.3). Failures return to `/sign-in` with one message (A); one Google OAuth client
  serves both Supabase projects, its secret only in Supabase (B); Google's app stays in Testing with the
  owner as the only test user (C). Same-email Google accounts link automatically (Supabase's default).
  **C corrected on 2026-11-18** (hand check 6.6): Testing mode doesn't limit an app asking only for basic
  scopes, so owner-only is enforced by turning off Supabase's "Allow new users to sign up" in both
  projects (owner's choice over leaving sign-up open or an app-code allowlist).
- **Unit 1.1 renamed 1.1a; unit 1.1b added:** owner's decision on 2026-11-17. 1.1b (reset link
  re-click, with a cookie rather than a database table) is a separate small unit, so 1.1a stays closed
  with its checks passed. It ships in the same combined release as 1.1a to 1.3. The spec file is now
  `context/feature-specs/phase-1/1.1a-email-sign-up-sign-in-password-reset.md`.
- **`proxy.ts` arrives in unit 1.1a, for session refresh only:** owner's decision on 2026-11-16. Supabase
  needs it to refresh expired access tokens; redirects stay in unit 1.2.
- **Every auth step is a Server Action; no browser Supabase client:** the session cookies are written
  by the server, and each action is validated like any public endpoint.
- **Default email templates with PKCE `code` links (amended 2026-11-16, option A):** the planned
  token-hash links need custom templates, which the free plan locks with built-in email. PKCE links need
  the same browser, which suits a single owner. `/auth/confirm` handles both, so custom SMTP can switch
  to token-hash links later with no code change. The actions set a fixed `next`, Supabase's Redirect
  URLs limit the origin, and `safeNextPath` limits the path. Custom SMTP (owner's Gmail) was not chosen
  because email would then reach strangers, and Pro is paid.
- **Password rule enforced by Supabase and mirrored in Zod:** owner's decision on 2026-11-16, at least 8
  characters with lowercase, uppercase and a digit. The owner first asked for "a digit or symbol", but
  Supabase can't enforce that, which would have left a gap for callers that bypass the app.
- **Sign-ups stay on in both projects:** owner's decision on 2026-11-16. Built-in email only reaches
  organisation members, so strangers can't confirm an account.
- **Real auth flow checked by hand for now:** owner's decision on 2026-11-16. Playwright covers pages,
  validation and redirects. Decide before unit 1.4 whether to run Supabase's local stack in CI.
  **Decided 2026-11-20 (unit 1.4, Question E):** no local stack in CI. The real 2FA flow runs locally only.
  **Changed 2026-11-23 (owner):** one test account for every browser test (`E2E_USER_*`, set to the
  second development account, 2FA off); the owner's own account is for hand checks. The flow test runs
  last, in its own Playwright project.
- **Authenticator-app 2FA (unit 1.4):** owner's decisions on 2026-11-20 and 2026-11-23, all the
  recommended options. A: factors read from Supabase (`getUser()`) only for `aal1` sessions, no Custom
  Access Token hook. B: a Security section on `/settings`. C: one TOTP factor; recovery is the setup key in
  the password manager, then the Supabase dashboard. D: turning 2FA off needs a current code. E: as above.
  F: a `needs-2fa` browser on a guest page goes to `/two-factor`, which offers Sign out.

- **Profile and preferred currency (unit 1.5):** owner's decisions on 2026-11-25, all the recommended
  options. A: notification preferences move to Phase 6, with the alerts they control. B: a display name
  only (optional, 50 characters), beside the read-only email. C: Frankfurter's currencies, default USD.
  D: the schema conventions in `code-standards.md`. E: the name in the account menu and the avatar now; the
  "Hi, <name>" greeting in Phase 6. The `profiles` row is created on the first save, with no trigger on
  `auth.users`.

- **Money module (unit 2.1):** owner's decisions on 2026-11-27, all the recommended options. A: the Amount
  and Currency fields are built now and render-tested; their browser test comes with 2.2. B: no decimal
  library until Phase 3's conversion (likely `decimal.js`); Phase 2 needs no arithmetic, and sums run in
  Postgres. C: amounts above 0, up to 999,999,999,999, always positive (direction is the transaction's
  type). D: decimal places as `Intl` shows them (none for HUF, IDR, ISK, JPY and KRW), fixed in the app.
  E: `Intl`'s standard symbols, locale fixed at `en-US` until Phase 14.

- **Transactions (unit 2.2):** owner's decisions on 2026-11-27, all the recommended options. A: separate
  new and edit pages, not a dialog. B: a new transaction's date starts at the browser's today; no time zone
  setting until Phase 4 needs one. C: dates from 1 Jan 2000 to one year ahead. D: a required description,
  up to 100 characters. E: the list shows the 50 most recent until 2.4. F: a status line from `?done=`, no
  toast library. Delete is permanent after a confirmation; another user's transaction answers 404.

- **Categories and tags (unit 2.3):** owner's decisions on 2026-11-27, all the recommended options. A: each
  user's own categories, from a starter list, not editable until Phase 14. B: the starter list in the spec.
  C: optional (first answered "required", changed back the same day). D: unused tags are deleted
  automatically. E: up to 10 tags of up to 30 characters, matched ignoring case. F: the category on list
  rows, tags on the edit page until 2.5.
- **Accounts added as unit 2.4; later Phase 2 units renumbered:** owner's decision on 2026-11-27. The
  transaction history with filters moved from 2.4 to 2.5, and notes and receipts from 2.5 to 2.6, so the
  history's filters can include accounts. Completed specs (2.1, 2.2) keep the old numbers as written; the
  living docs (`architecture.md`, `ui-context.md`, this file, the 2.3 spec) use the new ones.

- **Transfers added as unit 2.5; later Phase 2 units renumbered again:** owner's decision on 2026-11-28
  (2.4 spec, Question G). Accounts get balances (2.4), so transfers between them come next as their own
  table, never income or expense. The history with filters moves from 2.5 to 2.6 (it shows transfers), and
  notes and receipts from 2.6 to 2.7. Completed specs keep the numbers they were written with; code
  comments are updated in unit 2.4's build.
- **Phone Back button and dialog back gesture through the History API:** owner's UI change of
  2026-12-01. No new dependency: the Navigation API where the browser has it, else an index in
  `history.state`; each open dialog adds a same-address history entry. Every later sub-page and dialog
  follows it (`architecture.md` → Navigation History).

- **Transfers are one row with two sides; deleting an account offers a choice:** owner's answers to the
  2.5 spec (2026-12-01). A transfer is never income or expense; its fee is an ordinary linked expense. In
  the list it shows as two rows, sent and received. Deleting an archived account with history either
  hides it (`deleted_at`, history kept) or deletes its own entries, and never changes another account's
  balance; the name is typed either way. This replaces 2.4's Question E2 rule.
- **The history is one page with its filters in the address; no TanStack Table yet:** owner's answers to
  the 2.6 spec (2026-12-02, every recommendation). Plain rows, 50 a page with Previous/Next, one value per
  filter (date range with presets, type, account, category, tag, search on descriptions and notes), no
  totals until Phase 3, a View transactions link on the account page, filters applied at once with
  `router.replace`, and a phone Filters toggle (a Filters sheet at every width since 2026-12-02). One read-only cross-table query (`lib/db/history.ts`)
  orders and pages; the owning modules build the views.
- **No notes on incomes and expenses:** owner's decision on 2026-12-03. The required description (up to 100
  characters, searchable) covers them, so unit 2.7 is receipts only. A transfer keeps its short note (2.5).
- **Unit 2.7's Questions A to G:** owner's answers on 2026-12-03. A: receipts on incomes, expenses and
  transfers (not on fees). B, C, E, F as recommended: added in the Add dialog and on the entry's page; JPEG,
  PNG, WebP or PDF, 5 MB each, 5 per entry; a paperclip on history rows; Storage enforces 2FA. D: a preview
  dialog inside FinTrack instead of a new tab. G: receipt backups and a full restore drill inside 2.7; no
  off-machine copy of the backups, so the Phase 0 follow-up is closed. H to J as recommended: images
  preview inside the dialog and PDFs open in a new tab; `rclone` with S3 keys, each file through `gpg`;
  the drill restores into a throwaway local Postgres 17 server and a temporary development bucket folder,
  then yearly. Spec approved and the go to build given the same day.

- **Unit 3.1's Questions A to E:** owner's answers on 2026-12-05, every recommendation. A: Frankfurter v2,
  ECB only (v1 is deprecated; v2's blended rates are rounded and revised). B: 3.2 stores EUR-based rates;
  3.3 crosses them. C: exact digits through the JSON reviver's source text, never a float. D: no retry in
  the adapter; the daily job catches up. E: no test calls the real API; recorded answers only.

- **Unit 3.2's Questions A to F:** owner's answers on 2026-12-09. A: rates from **2025-01-01** (a fixed
  recent floor, not 2000-01-01); entries dated earlier have no rate. B to F as recommended: daily at 06:00
  `Asia/Singapore`; nothing recorded for a missing quote; a path target with `CRON_SECRET`; the natural
  primary key (`base`, `quote`, `rate_date`); the agent fills development's rates.

- **Unit 3.3's Questions A to G:** owner's answers on 2026-12-10. A: `decimal.js`. B: the latest earlier
  publication, at most 14 days older (a date after today is looked up as today). C: no rate is said openly;
  totals leave such entries out and count them. D: balances at the latest rate; transactions and the
  history's totals at each entry's own date. E: the Accounts total, an account's and a transaction's page,
  the history's totals; not history rows. F: **active accounts only** in the total. G: the agent refreshes
  development's rates. A Profile toggle to hide converted amounts was asked for and withdrawn the same day.

- **Unit 4.1's Questions A to J:** owner's answers on 2026-12-11. A: presets (every week, 2 weeks, month, year)
  plus Custom every N days, weeks or months. B, D, E, F, I as recommended: the last day of a shorter month (28 Feb
  for 29 Feb); one app time zone, `Asia/Singapore`, until Phase 14; no past start; no tags, receipts or
  transfers on rules; 4.1 and 4.2 reach production together. C: never, an end date, after N times, and a pause.
  G: a Recurring page under Transactions and a Repeat option in Add transaction. H: archiving pauses an
  account's rules, with a notice first; deleting deletes them. J: split into 4.1a and 4.1b.

## Session Notes

- Unit 0.6 (2026-11-15): Vercel's default Node.js is 26.x, with 24.x and 22.x available, so
  `engines.node: "24.x"` pins it. Owner's time zone is `Asia/Singapore` (no daylight saving time).
- Production `_prisma_migrations` ownership and grants: **fixed and confirmed on 2026-11-16**.
  - **The problem:** the table was owned by `postgres`, and `anon`, `authenticated` and `service_role` had
    every privilege on it. Most likely unit 0.4's `migrate deploy` used the `postgres` string.
  - **Why no exposure:** the Data API is off, and RLS is on with no policies.
  - **The fix, run by the owner in the production SQL Editor:**
    - the pre-check passed (`postgres` is a member of `prisma`);
    - `alter table public._prisma_migrations owner to prisma;`
    - `revoke all on table public._prisma_migrations from anon, authenticated, service_role;`
  - **Confirmed:** the owner is `prisma`, and only `prisma` has grants.
  - **Also confirmed:** `relforcerowsecurity` is `false` in both projects. That is expected: `init` only
    enables RLS, and code-standards forbids forcing it.
  - **Confirmed:** `relrowsecurity` is `true` in production. Production now matches development: owner
    `prisma`, grants for `prisma` only, RLS on and not forced.
- Backups: the owner runs the routine in `architecture.md` → Backups on the 1st of each month, from
  2026-12-01, and before every production `migrate deploy`.
- For Phase 1: `proxy.ts` must leave `/api/cron/*` alone (its matcher does, since unit 1.1a), and the
  production `*.vercel.app` URL must be added to Supabase Auth (done as the Site URL in unit 1.1a). The
  Google client (unit 1.3) only needs the Supabase callback URLs, not the app's URL.
- Unit 1.1a (2026-11-16): `next build` inlines `NEXT_PUBLIC_` values, so a local `npm run build` uses
  `.env.local`'s development project, while CI uses unreachable placeholders. The e2e sign-in error test
  accepts either outcome. The 12 `npm audit` issues are unchanged (left for Phase 12).
- Unit 1.1a: Supabase's default email link lifetime is 1 hour, not 24, so the check-email page states no
  duration.

- Stack and scope were chosen on 2026-11-05. Unit 0.2 added the shadcn/ui dependencies on
  2026-11-12. Unit 0.3 added Prisma 7.10.1 on 2026-11-13.
- Playwright is set up (unit 0.5): browser checks use `npm run test:e2e` after `npm run build`. The
  earlier `playwright-core`-from-the-scratchpad workaround is no longer needed.
- Units 0.1 and 0.2 were committed and pushed to `main` on GitHub (`DarylRamos/fintrack`) on
  2026-11-12. Source `.docx` documents are git-ignored.
- Units 0.3 and 0.4 were committed together (`3b738dc`) and pushed to the `development` branch on
  2026-11-13, at the owner's request. `main` is unchanged, and work now happens on `development`.
- `git status` already showed uncommitted starter changes before this work (deleted `public/`
  assets; edits to `app/globals.css` and `app/page.tsx`).
- Prices and free-tier limits came from web searches on 2026-11-05. Recheck them before relying
  on them.
- Prisma 8 is not stable yet: on 2026-11-13, the `prisma` npm `latest` tag pointed at `8.0.0-rc.33`,
  while `@prisma/client` and `@prisma/adapter-pg` were at 7.10.1. The project uses 7.10.1. Follow the
  docs for the installed version, and ignore the CLI's "update to latest" banner.
- Supabase free plan (checked 2026-11-13): two active projects are allowed, and projects with low
  activity over 7 days are paused and must be restored by hand. Whether the daily heartbeat counts as
  activity is checked on or after 2026-11-23 (see In Progress).
- Both Supabase projects are in `ap-southeast-2` (Sydney), and both were active at the same time on
  2026-11-13.
- Production CLI checks can't tell the projects apart from the output, because both use the same
  regional pooler host. Check that the pasted string's user is `prisma.<prod-ref>` first.
- npm 11's allow-scripts guard skipped the install scripts of `prisma` and `@prisma/engines`. The CLI
  and schema engine work without them, so they weren't approved. The project's own `postinstall`
  (`prisma generate`) is not affected.
- Unit 0.4 (2026-11-13): `prisma` has `rolbypassrls = true` and can insert and read under forced RLS
  with no policies. Tables it creates give `anon` and `authenticated` no grants. Security Advisor's Info
  item "RLS enabled, but no policies exist" is expected on every table.
- The owner's terminal is Git Bash. PowerShell's `$env:` syntax fails there and the Prisma CLI silently
  falls back to `.env.local` (development). The first production attempt in unit 0.4 hit development
  this way; the Bash routine in `architecture.md` fixed it.
- Unit 0.5 (2026-11-15): `npm audit` reports 12 low and moderate issues in existing packages (`shadcn`
  and the ESLint/TypeScript chain), none from Vitest or Playwright. Left for Phase 12.
- Unit 0.5 (2026-11-15): the first CI run failed at `typecheck` because `LayoutProps` and `next-env.d.ts`
  are generated and git-ignored. `typecheck` now runs `next typegen` first. Commits `8188483` and
  `1804d93` are on `development`; `main` is unchanged.
- Folder tidy (2026-12-15): `IosInputZoomGuard` moved from the root of `components/` to
  `components/layout/ios-input-zoom-guard.tsx`, the new home for app-wide pieces the root layout mounts
  that belong to no feature (owner's choice). `architecture.md` and `code-standards.md` list the folder;
  nothing sits loose at the root of `components/` any more.
