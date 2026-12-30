# Code Standards

## General

- Keep modules small and single-purpose.
- Fix root causes; do not layer workarounds.
- Do not mix unrelated concerns in one component or route.
- Do not add abstractions until a second real use needs them. External providers are the
  exception, per `architecture.md`.
- All user-facing text is English. Do not add a translation layer.

## TypeScript

- Strict mode is required throughout the project.
- Avoid `any`. Use explicit interfaces or narrowly scoped types.
- Validate unknown external input with Zod at system boundaries before trusting it. This
  includes form data, provider responses, CSV imports and `$queryRaw` results.
- Represent money crossing to the client as decimal strings, and never use `number` for
  it. Calculations go through `lib/money`.
- **The drawing exception** (unit 5.2, the owner's answer R-H; points added by unit 5.3): a chart slice's,
  bar's or point's size may be a `number`, made only by `chartValue` (`lib/dashboard/breakdown.ts`) from an
  exact share (`shareOf` in `lib/money/convert.ts`). It is never shown, summed or stored; every amount and
  percentage shown comes from the exact strings, and a chart's tooltip reads them from the slice's or point's
  data, never from its drawn value. A line chart's point is its share of the axis's top tick
  (`lib/dashboard/trend.ts`), so its axis runs from 0 to 1 and its tick labels are the tick amounts themselves.
- Amounts come in only through `parseAmountInput` (via `moneySchema`, or `moneyShape` plus
  `.transform(withCanonicalAmount)` in a larger schema, `lib/validation/money.ts`) and go out only through
  `formatMoney` (`lib/money/format.ts`), never `Number(amount)`, `parseFloat` or `toLocaleString`
  (unit 2.1). The one other way out is `formatMoneyCompact` (same file, unit 5.3), for a chart axis's tick
  labels only ("SGD 4K"); every figure a user reads goes through `formatMoney`. User input is refused, never rounded. The data layer returns a `Decimal` as the canonical
  string with `toFixed(currencyDecimals(currency))`.
- Signed amounts, such as an account's opening balance, come in only through `parseSignedAmountInput`
  (`lib/money/amount.ts`, unit 2.4): an optional leading `-`, then `parseAmountInput`'s rules, zero
  allowed, never `"-0.00"`.
- Currency rules use `currencySchema` from `lib/validation/money.ts`, the one currency check.
- Exchange rates are exact decimal strings (`RateString` in `lib/fx/provider.ts`: positive, at most 18
  digits before the point and 10 after, the provider's own digits kept), never a `number` (unit 3.1).
  Provider JSON is read with `parseJsonExactNumbers` (`lib/fx/exact-json.ts`), never plain `JSON.parse`,
  so a rate never passes through a float. An answer that breaks a rule is refused (`invalid`), never
  rounded or repaired.
- `fx_rates` is written only by the daily sync (`syncRates` in `lib/fx/sync.ts`, through `saveRates` in
  `lib/db/fx-rates.ts`), and only by insert with `skipDuplicates`: a stored rate is never updated or
  deleted (unit 3.2). Rates go into `numeric` as their `RateString` text. `syncRates` takes its provider,
  store and clock as arguments, so its tests use fakes and it imports no server code.
- Exchange rates come only through `ExchangeRateProvider` from `getExchangeRateProvider()`
  (`lib/fx/index.ts`); nothing else calls a rate provider. Provider errors are `FxProviderError`; log only
  its `kind` and `status`, never a provider's body or a request URL.
- Converted figures (unit 3.3): arithmetic only through `lib/money/convert.ts` (`decimal.js`, never a
  `number`, `parseFloat` or `toNumber()`); exact until one rounding at the end, half away from zero, to the
  target's decimal places, so a total is never a sum of rounded parts. Which rate a figure uses comes only
  from `lib/fx/rates.ts`; pages and components never pick one. A figure with no usable rate says so (and a
  total counts what it left out); it is never guessed or filled with an older rate. Stored amounts are never
  converted or rewritten: conversion happens only when a page is shown.
- Use calendar `date` values for a transaction's date, not timestamps, so totals don't
  shift across time zones.

## Next.js

- This version differs from older conventions, for example using `proxy.ts` rather than
  middleware. Check the relevant guide in `node_modules/next/dist/docs/` before using a
  Next.js API, and heed deprecation notices.
- Default to Server Components. Add `use client` only when browser interactivity requires
  it.
- `cacheComponents` is on. Follow the bundled docs for wrapping dynamic content in
  `Suspense`.
- Cache Components keep up to three visited routes mounted in React's `<Activity>`, with their client
  state, so a form reopened by a link would show its earlier state. A form that starts from server data
  gets a fresh `key` from the server on each render (unit 2.3's transaction forms); back and forward
  still restore a draft. See `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`.
- Pages reached from inside another page (detail pages, not the navigation's) pass `parent` to
  `PageHeader` (and to `DetailSkeleton`), which gives them the phone Back button (owner's UI change of
  2026-12-01; `ui-context.md` → Back Button). Pages in the navigation don't.
- Every dialog calls `useCloseOnBack(open, close)` from `components/app-shell/navigation-history.tsx`,
  where `close` does what ✕ does (and does nothing while a delete is under way), so the phone's back gesture
  closes it. A dialog that changes its own page's address while open (the history's Filters sheet) passes
  `{ keepAddress: true }`. Nothing else calls `history.pushState`, and no other dialog navigates as it
  closes. `instrumentation-client.ts` only starts the Back listener before Next.js's router. See
  `architecture.md` → Navigation History.
- Do not use `use cache` for per-user data by default (invariant 9). Shared reference data
  such as exchange rates may be cached.
- Use Server Actions for app mutations. Treat each as a public endpoint, checking auth,
  ownership and input every time.
- Keep Route Handlers focused on a single responsibility: scheduled jobs, file exports, auth
  callbacks (`app/auth/*`, such as the email link handler `app/auth/confirm`), and opening a stored file
  (unit 2.7: `GET /transactions/attachments/<id>` checks the session, 2FA and ownership, then answers `303`
  to a short-lived signed URL with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`), and a small
  read the browser makes on its own (unit 6.2: `GET /api/notifications/unread-count` and `latest`), since Server Actions
  run one at a time. A route under `/api/` answers 401 itself; the proxy doesn't protect it.
- The app layout doesn't re-render on navigation, or on a Server Action's `redirect()` alone. An action that
  changes something the layout shows (the bell's count) calls `refresh()` first. A save made in a dialog never
  calls the server `refresh()`: the page refreshes itself, so a half-filled form behind it isn't reset. Never
  refresh on a timer, for the same reason (unit 6.2).
- Never send a file through a Server Action or a Route Handler: Vercel refuses request bodies over 4.5 MB.
  The browser uploads straight to Storage through a signed upload URL that a Server Action makes after its
  checks, and a second action checks the stored file before it counts (unit 2.7).
- Protect pages through `proxy.ts` for redirects, but authorize in the server code that
  reads or changes data.

## Prisma

- Check the docs for the installed Prisma version, as examples online may target an older
  one.
- Use one shared Prisma Client, `db` from `lib/db/client.ts`, marked `server-only`. Only files in
  `lib/db/` may import it or anything in `lib/db/generated/`.
- `lib/db/generated/` is generated by `prisma generate` (also run on `postinstall`). It is
  git-ignored and never edited.
- Keep `prisma`, `@prisma/client` and `@prisma/adapter-pg` on the same exact version. Use stable
  releases only; npm's `latest` tag for `prisma` has pointed at a release candidate.
- The app connects through `DATABASE_URL` (transaction pooler). The Prisma CLI and migrations use
  `DIRECT_URL` (session pooler), set in `prisma.config.ts`. See `architecture.md`.
- Data-layer functions take `userId` as a required argument and filter by it on every read
  and write to user-owned tables.
- Use `Decimal` columns: `@db.Decimal(19, 4)` for money and `@db.Decimal(28, 10)` for
  investment quantities and exchange rates.
- Schema conventions (owner's decision on 2026-11-25, unit 1.5, Question D):
  - Models are PascalCase and singular (`Profile`, `GoalMilestone`); tables are snake_case and plural
    through `@@map` (`profiles`, `goal_milestones`).
  - Fields are camelCase in Prisma, with snake_case columns through `@map` (`preferredCurrency` →
    `preferred_currency`), so raw report queries need no quoted names.
  - Primary keys are `id`, a UUID made by Postgres:
    `@id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`. `profiles.id` is the exception: the auth
    user's ID, with no default.
  - Every user-owned table has `userId String @map("user_id") @db.Uuid`, indexed (`profiles` uses its
    `id`).
  - Shared reference tables (unit 3.2's `fx_rates`) have no `userId`, and their data-layer functions take
    none. Such a table may use its natural key as a composite `@@id` instead of a UUID `id` (3.2,
    Question E): its rows are found by what they are, and a second insert of the same key is a conflict.
  - Timestamps: `createdAt` (`@default(now())`) and `updatedAt` (`@updatedAt`), both
    `@db.Timestamptz(3)`. Calendar dates are `@db.Date`.
  - Currency codes are `@db.Char(3)`, ISO 4217, upper case, from `lib/money/currencies.ts`.
  - Hand-added check constraints are named `<table>_<column>_<rule>`
    (`profiles_preferred_currency_format`).
  - Enums (unit 2.2): a PascalCase Prisma enum with lower-case values, its Postgres type snake_case through
    `@@map` (`TransactionType` → `transaction_type`). Use one only for a short, stable set.
- Data-layer modules live in `lib/db/<table>.ts`, one per table, and return plain values (strings,
  never Prisma objects). Defaults for a missing row live in the data layer or `lib/`, not as database
  defaults, so there is one source.
- Convert `Decimal` values to strings before they leave the data layer.
- Single-row reads and writes on a user-owned table filter on `id` **and** `userId` together
  (`findFirst`, `update` with `where: { id, userId }` and P2025 as "not found", `deleteMany` with a count),
  so another user's row behaves exactly like a missing one (unit 2.2). Check an ID with `z.uuid()` before
  the query.
- Links between user-owned rows (unit 2.3): every foreign key from one user-owned table to another
  includes `user_id` (a composite key onto a `@@unique([id, userId])` target), so the database itself
  refuses a link across users; add the row's other invariants too where they matter (`type` for a
  transaction's category). A link table carries its own `user_id`. Never use `onDelete: SetNull` on such a
  key (it would null `user_id`); `onUpdate: Restrict` where a cascade could rewrite a row's meaning. A
  foreign-key violation (P2003) may stand for the refusal itself, instead of a read before the write.
  With more than one foreign key on a table, map a P2003 (or a P2002) by the constraint it names:
  `@prisma/adapter-pg` puts it in `error.meta.driverAdapterError.cause.constraint.index` (checked on
  Prisma 7.10.1, unit 2.4); one that names no known constraint stays an error.
- Rules Prisma can't express, such as a case-insensitive unique name (`lower(name)` expression index),
  are hand-added SQL in the migration, with a comment in `schema.prisma` naming them (unit 2.3).
- Data that must change together is written in one interactive `db.$transaction` with an explicit
  `timeout` (each round trip from a laptop to the pooler is about 300ms; Prisma's default limit is 5s).
  Keep round trips few. Helpers that take part in another module's transaction accept its `TxClient`
  (`lib/db/client.ts`).
- A row kept but hidden with `deleted_at` (unit 2.5's deleted accounts) is filtered out (`deletedAt:
  null`) of every list and single-row read and write, except where its spec says otherwise (the entries
  that use it still read its name). Its unique rules become partial indexes (`WHERE deleted_at IS NULL`).
- Match user-typed names in code, never with a case-insensitive Prisma filter on user input, which may
  become an `ILIKE` pattern where `_` and `%` are wildcards (unit 2.3's tags).
- Calendar dates (`@db.Date`) are written as `new Date("<YYYY-MM-DD>T00:00:00.000Z")` and read back with
  `toISOString().slice(0, 10)`, so no time zone shifts the day (unit 2.2).
- Change the schema only through Prisma Migrate. Run `migrate dev` only against the
  development Supabase project, and apply changes to production with `migrate deploy`.
- Do not use `db push` on a database with real data, and do not edit a migration that has
  already been applied.
- Every new table's migration enables RLS through hand-added SQL
  (`migrate dev --create-only`), with no public policies.
- Migration workflow: change `schema.prisma`, run `npx prisma migrate dev --create-only --name <name>`,
  add `ALTER TABLE "<table>" ENABLE ROW LEVEL SECURITY;` for each new table, review the SQL, then run
  `npx prisma migrate dev` to apply it to development. Commit the migration folder and
  `prisma/migrations/migration_lock.toml`. Production follows the routine in `architecture.md`.
- Do not use `FORCE ROW LEVEL SECURITY` on app tables. It was only used to test the `prisma` role in
  unit 0.4.
- Do not model or migrate the Supabase `auth` schema.
- Use `$queryRaw` tagged templates for complex report queries. Never use
  `$queryRawUnsafe` or build SQL from strings. Optional conditions use `Prisma.sql` and `Prisma.empty`
  (`lib/db/history.ts`), so every value stays a bound parameter.
- A read-only query across tables lives in its own `lib/db` module (unit 2.6's `history.ts`) and builds its
  rows with the owning modules' views; writes stay in the table's own module.
- Text search on user input uses `strpos(lower(<column>), lower(<text>)) > 0`, never `LIKE`/`ILIKE`, so
  `%`, `_` and `\` are never wildcards.
- Prisma reads each relation with its own statement (relation joins are off), so a relation the schema
  requires can come back null when another request deletes it between the statements. Views built from
  nested selects must tolerate that (unit 2.6: `lib/db/transactions.ts` treats such a row as missing).
- Prisma fills `@default(now())` per row in the client, so rows written in one database transaction get
  slightly different `created_at` values; don't rely on them being equal (unit 2.6: a fee sorts by its
  transfer's entry time).

## Styling

- Use the CSS custom property tokens in `ui-context.md`, with no hardcoded hex values (the Google logo's
  brand colours are the only exception; see `ui-context.md`).
- Follow the border radius scale in `ui-context.md`.
- Use Tailwind utilities. Add custom CSS only for token definitions or what utilities can't
  express.
- Build mobile-first, with no horizontal page scroll at phone width.
- Keep interfaces keyboard-accessible, with visible focus states and labeled controls.

## API Routes

- Validate and parse request input before any logic runs.
- Enforce auth and ownership before any mutation.
- Return consistent shapes: `{ data }` on success and `{ error: { code, message } }` on
  failure, with accurate HTTP status codes. Server Actions return the same shape.
- Never expose stack traces, SQL or provider errors to the client.
- Error pages (`app/error.tsx`, `app/global-error.tsx`, and later in-shell ones) use `ErrorStatus` from
  `components/status-page`: they show only the error's `digest` as a reference, never `error.message`
  or a stack, and log nothing in the browser. Type the `error` prop as `unknown`, and recover with
  `retry`, not `reset`.
- Pages that can't find a record, or find another user's, call `notFound()` in both cases.
- Data Server Actions (unit 1.5's `updateProfile` is the first) call `getSignedInUser()` first, then
  validate with a shared Zod schema in `lib/validation/`, then call the data layer with the session's
  user ID. They return `{ data }` or `{ error: { code, message, fieldErrors? } }` with `NOT_SIGNED_IN`,
  `INVALID_INPUT` or a save failure code, and log only the error's `name` and a Prisma `P####` code. The
  shape, `failure()` and `logActionError()` are shared in `lib/actions/result.ts` (unit 2.2); each action
  file keeps its own codes and messages. An action that ends in `redirect()` calls it outside every `try`
  (Next.js throws to redirect).
- A schema whose output feeds the action (as the forms send parsed values) must also accept its own
  output: parsing twice gives the same result (unit 1.5's `null` display name).
- A form schema shows every field error in one submit: a cross-field check uses Zod's `when` option, and
  no field check uses `abort: true`, which would stop the object-level checks (unit 2.2's amount check).
- Scheduled routes live in `app/api/cron/<job>/route.ts`, one per job, each with its own schedule in
  `vercel.json`. They export only `POST` (Schedules' default, never cached), call `authorizeCron` from
  `lib/cron/authorize.ts` before any work, fail closed when `CRON_SECRET` is unset, set
  `Cache-Control: no-store`, and never log secrets or error messages, only an error's name.
- Every step a scheduled route runs is idempotent, since a run can be repeated or skipped. A job that
  can't finish in one run (unit 3.2's backfill) caps its own work per run (requests and time, under the
  route's `maxDuration`) and continues from what is stored on the next run.
- Only a scheduled job may read rows across users, and only their IDs and owners (unit 4.2's
  `listDueRules`); everything it then reads or writes filters on each row's own `id` and `userId`.
- `proxy.ts` must not run on, or redirect, `/api/cron/*`; the route's secret check is its authorization.
  Its matcher excludes it.

## Auth

- Use `getCurrentClaims()` from `lib/auth/session.ts` (built on `getClaims()`) to identify the user on
  the server. Never trust `getSession()` on the server. Pages and components read the user only through
  `getCurrentClaims()`, never `supabase.auth.getClaims()` directly: it awaits `io()` first, because
  `getClaims()` reads `Date.now()`, which Cache Components forbids while prerendering an App Shell.
- Create a new Supabase client per request (`createSupabaseServerClient()`); never share one.
- Every Supabase client passes `cookieOptions: sessionCookieOptions(...)` (`lib/auth/cookie-options.ts`),
  so session cookies are `Secure` over HTTPS; `@supabase/ssr`'s defaults leave it off.
- Auth Server Actions validate with the shared schemas in `lib/validation/auth.ts` before calling
  Supabase, and return `{ error: { code, message } }` (plus `fieldErrors` for invalid input).
- Auth messages and redirects never reveal whether an email address has an account.
- Log only an auth error's `name` and Supabase `code` (`logAuthError`), never its message, the email or
  a token.
- Email links redirect only to paths in `lib/auth/redirect.ts`'s allowlist. Build an email link's
  redirect URL with `emailRedirectUrl()` from the request's `Origin` header; never take a URL from form
  input.
- Pages and Server Components get the user through `requireUser()` (`lib/auth/session.ts`), which also
  sends a session that owes its 2FA code to `/two-factor`. Server Actions that read or change user data
  use `getSignedInUser()` and return an error result rather than redirecting; it is `null` until 2FA is
  done (invariant 6). Only auth code (the 2FA step, the reset flow) uses `getCurrentClaims()` directly.
- Whether a user has 2FA comes only from Supabase (`getUser()`, or a sign-in response's `user`), through
  `verifiedTotpFactor()` in `lib/auth/assurance.ts`; never from the session cookie's copy of the user,
  which the browser can edit. When that check fails, treat the session as `needs-2fa` (fail closed).
- 2FA actions check that a factor ID belongs to the user (from `getUser()`) before using it, and a
  verified factor is only removed after a current code. Never log or return codes, setup keys, QR codes,
  `otpauth://` URIs or factor IDs, except the setup key and QR code returned once to the user setting up.
- The 2FA step continues only through `safeTwoFactorNext` (a safe app page, or `/reset-password`).
- Every page is protected unless it is listed in `lib/auth/paths.ts`. A new public page must be added
  there as a guest page or an open page; the proxy's rules and `safeReturnPath` both read those lists.
  `/two-factor` (`TWO_FACTOR_PATH`) is its own kind: shown only in the `needs-2fa` state.
- The proxy redirects only `GET` and `HEAD` requests, and every redirect goes through
  `redirectWithSession` so refreshed session cookies are kept. Never redirect Server Action `POST`s.
- The sign-in return path goes through `safeReturnPath`; never redirect to a `next` value directly.
- Build the Google sign-in return URL with `oauthRedirectUrl()` from the request's `Origin` header; never
  take a URL from form input. `/auth/callback` returns only through `safeReturnPath`, and logs an OAuth
  `error` parameter only through `logProviderError` (a safe code); never log `error_description`.
- Client components don't import `lib/auth/errors.ts` (it pulls Supabase into the browser bundle); a
  page passes any message they need as a prop.
- The `fintrack-reset-pending` cookie (`lib/auth/reset-pending.ts`) only chooses the page for a browser
  that is already signed in; never treat it as proof of anything. Set it on every path to the reset
  check-email page, never only for real accounts.

## Data and Storage

- Relational data and file metadata belong in the database.
- Receipt files belong in the private storage bucket, never in the database.
- Only `lib/storage` calls Supabase Storage, and only with the user's own session
  (`createSupabaseServerClient()`), so the bucket's policies apply; only `lib/db/attachments.ts` touches
  `attachments`. A file's path is worked out from the user ID, the row's ID and its type, never taken
  from input or a file name.
- Check files on the server from what was stored, not from what the browser said: the real size, and the
  type from the first bytes (`sniffReceiptType`), never the name or the declared type. JPEG, PNG, WebP or
  PDF, up to 5 MB, 5 per entry (`lib/validation/attachment.ts`). The browser checks the same rules first,
  only to answer sooner.
- Never log file names, Storage paths, signed URLs or upload tokens; log an error's name and status only.
- Delete a stored file's row only after the file is gone: detach first, remove the file, then forget the
  row (`lib/attachments/cleanup.ts`). A Storage failure never fails the delete that caused it.
- Store a transaction's original amount and currency. Do not store converted totals.
- A recurring rule's dates come only from `lib/recurring/schedule.ts`, counted from the rule's start, and
  "today" for rules only from `todayInAppZone()` (`lib/recurring/today.ts`, `Asia/Singapore`), never from
  `new Date()` or the browser's date. The dashboard's periods use the same "today" (unit 5.1). Data-layer functions take "today" as an argument (unit 4.1a).
- A budget's spending (unit 6.1) comes only from `sumByCategory` and `convertGroups`
  (`lib/budgets/build.ts`), never a query or conversion of its own, so a budget always matches the dashboard's
  Expenses table. Usage is never stored. A limit is always in the preferred currency: only `saveProfile`
  changes it, through `convertBudgetLimits`, in the profile's own database transaction. Which limit a month has, and what a
  budget write does, comes only from `lib/budgets/limits-by-month.ts`; a write applies from this month on
  (`thisMonth(now)`, never from input) and never changes an earlier month (unit 6.5). A budget's bar width
  comes only from `chartValue`. The dashboard's budgets message (unit 6.4) takes its figures from the same usages and
  sums, and never congratulates while some spending has no rate.
- A rule's entries after its first are added only through `postRuleEntry` (`lib/db/recurring-rules.ts`),
  one date per database transaction, by the daily job or an action saving a rule due today (unit 4.2).
- Secrets stay in server-only environment variables, are never committed, and never use the
  `NEXT_PUBLIC_` prefix. This includes `DATABASE_URL`, `DIRECT_URL` and `CRON_SECRET`.
- The only `NEXT_PUBLIC_` variables are `NEXT_PUBLIC_SUPABASE_URL` and
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, which are public by design. Never use Supabase's secret key
  (`sb_secret_…`) or `service_role` key in the app.
- Do not log financial data, tokens or personal details.

## Testing

- Unit test all logic in `lib/money` and `lib/fx`, recurring schedules, and investment and
  debt calculations.
- Each feature that stores user data has a test proving one user can't read or change another
  user's data.
- Each feature's main flow has a Playwright test.
- Render tests of components use `react-dom/server` in Vitest's `node` environment, as
  `tests/unit/*.test.tsx`; no DOM library.
- Unit tests go in `tests/unit/` and run with `npm test` (`npm run test:watch` to watch). Database
  tests go in `tests/db/` and run with `npm run test:db`. Playwright tests go in `tests/e2e/` and run
  with `npm run test:e2e`, after `npm run build`.
- Run tests through the npm scripts, not bare `vitest`, which runs both Vitest projects and stops at the
  database setup's "run on CI" message. On Windows, run Vitest from PowerShell in the workspace folder,
  not Git Bash: Git Bash's `/c/...` working directory makes Vitest load itself twice (`C:/` and `c:/`),
  and every test file fails with "failed to find the current suite" (unit 2.4).
- Cache Components keep left pages in the document, hidden: in Playwright, a text check that could also
  match a kept page uses `.filter({ visible: true })`, and form fields are found inside their dialog.
  Element IDs must stay unique across pages that can be kept together (owner's UI change of 2026-11-29).
- Signed-in Playwright tests that need accounts use `tests/e2e/accounts-helpers.ts`; each spec file names
  its accounts with its own prefix ("E2E", "E2A", "E2N" in `navigation.spec.ts`, "E2S" in
  `notifications.spec.ts`, "E2X" for transfers, "E2H"
  for the history, "E2R" for receipts, "E2U" for recurring rules), because files run in
  parallel on the one test account and a clean-up must never touch another file's data (unit 2.4).
- In Playwright, `page.goBack()` stands in for the phone's back gesture. A test that saves runs in the
  desktop project and can resize to a phone (`page.setViewportSize`) to check phone-only parts such as the
  Back button (`navigation.spec.ts`).
- Database tests run on CI's throwaway Postgres, or locally on a throwaway server from the `pgsql`
  folder started with `-c timezone=UTC` (the `pg` adapter sends dates without their zone, unit 2.7). There
  is no local test env file, and `tests/db/setup.ts` refuses any Supabase host. They may create data freely, since the database is
  discarded after each run.
- Tests don't import Prisma Client directly. The RLS test uses `pg` against the system catalogs.
- CI logs are public, so tests never print connection details or personal data. Tests that touch
  Storage (`receipts.spec.ts`) record no trace, screenshot or video, never print file names, paths or
  signed URLs, and wait at clean-up until their files are gone from the bucket. `storage-session.ts`
  builds a Storage client from the browser's own session cookie, to prove what Storage itself refuses.
- Tests import `describe`, `test` and `expect` from `vitest` explicitly, with no globals.
- Conversion tests use `tests/unit/fx-rate-lookup-fake.ts`, an in-memory `RateLookup` (unit 3.3). The
  Playwright tests that change the preferred currency (`profile-currency.spec.ts`, then
  `conversion-currency.spec.ts`) each run in their own project after the desktop and phone runs, and the 2FA
  flow after them: every spec shares the test account's preferred currency.
- No test in the repository calls a real external provider (unit 3.1, Question E). Provider tests replay
  recorded answers (`tests/unit/fixtures/frankfurter/`, public reference rates) through an injected
  `fetch` (`createFrankfurterProvider({ fetch })`).
- CI must pass before merging into `main`.

## File Organization

- `app/` — Routes, layouts and feature Server Actions.
- `components/ui/` — Generated shadcn/ui components.
- `components/layout/` — App-wide pieces the root layout mounts once that belong to no feature, such as
  `ios-input-zoom-guard.tsx`. Nothing sits loose at the root of `components/`.
- `components/app-shell/` — The sidebar, phone top bar, page header and account area (the user menu,
  rendered once by the app layout: beside the page header from `md`, in the top bar on phones) shared by
  signed-in pages (with the bell since unit 6.2; `header-room.ts` is the room both
  page headers keep for them); the phone Back button (`back-button.tsx`) and the history behind it and the dialogs'
  back gesture (`navigation-history.tsx`), since the owner's UI change of 2026-12-01.
- `components/auth/` — The auth layout's brand panel and illustration, the auth forms and their shared
  pieces (`use-auth-form.ts`, `form-field.tsx`, `styles.ts`), the Google button (`google-sign-in.tsx`,
  `google-logo.tsx`), the status shared by the email form and the Google button
  (`auth-form-status.tsx`), and the 2FA step's form and code field (`two-factor-form.tsx`,
  `code-input.tsx`, unit 1.4).
- `components/profile/` — The Profile page's Personal details card and form (`profile-card.tsx`,
  `profile-form.tsx`, unit 1.5).
- `components/settings/` — The Settings page's sections: Security (`security-card.tsx`) with the 2FA row,
  setup panel and turn-off dialog (`two-factor-section.tsx`, `two-factor-code-form.tsx`), unit 1.4.
- `proxy.ts` — Session refresh for every page request, plus the route rules (unit 1.2a).
- `components/transactions/` — The Transactions list (`transaction-list.tsx`, `transaction-list-view.tsx`),
  Add transaction's dialog and the list's messages (`add-transaction.tsx`, owner's UI change of
  2026-11-30), the form (`transaction-form.tsx`), the type control and the delete dialog (unit 2.2), the Category and Tags
  fields (`category-field.tsx`, `tag-field.tsx`, unit 2.3), the Account field (`account-field.tsx`, unit
  2.4), the transaction's page and its Edit dialog (`transaction-details.tsx`,
  `transaction-details-view.tsx`, owner's UI change of 2026-11-29); the Add dialog's tab draft and the
  forms' account option type (`entry-draft.ts`, unit 2.5); the history's filter sheet, its fields, pager and wording
  (`history-filters.tsx`, `history-filter-form.tsx`, `history-pager.tsx`, `history-text.ts`, unit 2.6).
- `components/transfers/` — The transfer form, page, delete dialog and wording (unit 2.5).
- `lib/history/` — The history's address and Date presets (`params.ts`, `presets.ts`, unit 2.6); pure.
  `lib/validation/history.ts` parses the address: **a bad search parameter is ignored, never an error**,
  and IDs not in the user's own lists are dropped before any query.
- `lib/categories/` — The starter categories and their order (`starter.ts`, unit 2.3).
- `lib/accounts/` — The account kinds, their labels and icons (`kinds.ts`, unit 2.4).
- `components/attachments/` — Receipts (unit 2.7): the entry page's card, the Add dialog's field, the
  preview dialog, the browser's upload steps and the wording.
- `lib/storage/` — The only code that calls Supabase Storage (`receipts.ts`, unit 2.7). Server-only.
- `lib/attachments/` — Removing leftover receipt files (`cleanup.ts`, unit 2.7). Server-only.
- `supabase/` — SQL and scripts the owner runs against Supabase's own schemas and for backups
  (`storage-receipts.sql`, `row-counts.sql`, `backup-receipts.sh`, `restore-drill.sh`). Never run by the
  app. Shell scripts keep Unix line endings (`.gitattributes`) and are run with `bash`, not pasted.
- `components/accounts/` — The Accounts page's list, row, wording and dialogs, and the account's page
  (`account-details.tsx`, `account-details-view.tsx`); the add and edit dialog is shared with the
  transaction form's New account (unit 2.4, owner's UI change of 2026-11-29).
- `components/details/` — The parts an item's own page shares (`detail-parts.tsx`).
- `components/status/` — The app's status pop-up (`status-message.tsx`): use `useStatusMessage` and
  `StatusToast` for every success message, and `useDoneParam` for one passed in `?done=`, so each hides
  after 6 seconds and clears when the page is left. Never remove a search parameter with
  `history.replaceState(history.state, …)`: Next.js ignores a call that carries its own state, and its
  router keeps the old address.
- `lib/actions/` — The data actions' shared result shape and safe logging (`result.ts`, unit 2.2).
- `components/money/` — The Amount and Currency fields (`money-fields.tsx`, unit 2.1); the converted line
  and the conversion wording (`converted-amount.tsx`, `conversion-text.ts`, unit 3.3). The select style
  they share with the Profile form is `selectClass` in `components/auth/styles.ts`.
- `components/dashboard/` — The Dashboard page's summary: the Server Component, the view and the wording
  (unit 5.1); the Breakdown (unit 5.2): its Server Component, the card, the wording, and `donut-chart.tsx`,
  the only file that imports Recharts directly (through shadcn's `components/ui/chart.tsx`).
- `lib/dashboard/` — The dashboard's periods and summary figures (`period.ts`, `summary.ts`, unit 5.1) and
  breakdowns (`breakdown.ts`, unit 5.2: ranking, "Others", shares, colour slots, `chartValue`); pure.
  Its figures come only from `sumHistory` and `convertHistoryTotals`, so the dashboard and the Transactions
  page can't disagree. Its months and years (revision 1) are worked out on `YYYY-MM-DD` strings, never with
  the local time zone.
- `components/budgets/` — The Budgets page, a budget's page, the form, the delete dialog, the usage bar
  and the wording (unit 6.1). Server Actions in
  `app/(app)/budgets/actions.ts`.
- `lib/budgets/` — A budget's month, state, percentage and fill (`usage.ts`), limit conversion
  (`limits.ts`) and usage from the month's sums (`build.ts`), unit 6.1; pure. The month's server read is
  `read.ts` (server-only). `insights.ts` (unit 6.4) is the dashboard message's rules, as data; its sentences are in
  `components/dashboard/budgets-message-text.ts`. Unit 6.5: `limits-by-month.ts` (a month's limits and the writes),
  `total.ts` (the total, and the spending outside the budgets) and `year.ts` (a year's or All time's results and chart
  values), all pure. The alert level's bounds live
  in `lib/validation/budget.ts` so the client form doesn't import `usage.ts`.
- `components/notifications/` — The Notifications page, its rows and wording, the header's bell, its desktop panel
  and its check on returning to the tab (`unread-check.ts`), unit 6.2. The panel is a popover, not a dialog, so it
  takes no history entry (no `useCloseOnBack`); a page change closes it. A row's text comes finished from `lib/notifications/view.ts` on
  the server; client files never import it, except its types.
- `lib/notifications/` — A notification's wording (`view.ts`, unit 6.2), the alert rules (`rules.ts`, pure) and raising
  them (`raise.ts`, server-only), unit 6.3. Code that saves an income or expense calls `alertAfterSave` after the save;
  nothing else creates a notification.
- `components/pager/` — Previous and Next for a paged list (`pager.tsx`), shared by the history and Notifications.
- `components/status-page/` — The 404 and error pages' shared layout (`StatusPage`) and error content
  (`ErrorStatus`).
- `components/<feature>/` — Feature-specific components.
- `hooks/` — Generated shadcn/ui hooks, such as `use-mobile.ts`. Not hand-edited.
- `lib/utils.ts` — Generated `cn()` helper. Not hand-edited.
- `lib/` — Server and shared logic: `db`, `auth`, `cron`, `money`, `fx`, `notifications`.
- `lib/cron/` — The `CRON_SECRET` check for scheduled routes.
- `lib/recurring/` — Recurring rules' dates (`schedule.ts`) and the app's "today" (`today.ts`), unit 4.1a;
  the daily posting run (`posting.ts`), unit 4.2.
  Pure, so the browser and the server share them.
- The Add transaction form validates with `newTransactionSchema` (`lib/validation/recurring.ts`, unit
  4.1b): `transactionSchema`'s fields plus the optional `repeat`. It lives there, not in
  `transaction.ts`, because `recurring.ts` already imports the transaction fields; a schema module never
  imports one that imports it. Edit keeps `transactionSchema`, which drops `repeat`.
- `lib/fx/` — The exchange rate provider interface, the exact-number JSON reader and the Frankfurter
  adapter (`provider.ts`, `exact-json.ts`, `frankfurter.ts`, `index.ts`, unit 3.1); the daily sync
  (`sync.ts`, unit 3.2); the rate rules and the converted figures (`rates.ts`, `conversion.ts`, unit 3.3),
  which take their rate lookup as an argument (`getRateLookup()` in `index.ts`), so they import no server
  code and their tests use a fake.
- `lib/auth/` — Supabase clients, session helpers (`getCurrentClaims`, `getSessionStatus`,
  `requireUser`, `getSignedInUser`, `getTwoFactorStatus`), the session state (`assurance.ts`), auth error
  mapping, the redirect allowlist and return path checks, and the proxy's route rules.
- `lib/validation/` — Zod schemas shared by forms and Server Actions (`auth.ts`, `profile.ts`, `money.ts`,
  `transaction.ts`, which also holds the category and tag rules, `account.ts`, `transfer.ts`,
  `attachment.ts`).
- `prisma/` — Prisma schema and migrations.
- `prisma.config.ts` — Prisma CLI config: schema and migrations paths, and the migration connection.
- `.env.example` — The required environment variables, with placeholder values only.
- `vercel.json` — Vercel config: function region, schedules and which branches deploy.
- `tests/unit/` — Vitest unit tests, with no database.
- `tests/db/` — Vitest database tests, run only on CI's throwaway Postgres. They reach tables through the
  `lib/db` modules (with `vi.mock("server-only")`), and use `pg` only for raw constraint and catalog
  checks; each test uses fresh random user IDs. `profiles.test.ts` (unit 1.5) holds the first cross-user
  test, `transactions.test.ts` (unit 2.2) the second, `categories-tags.test.ts` (unit 2.3) the third,
  which also checks the composite foreign keys in raw SQL, `accounts.test.ts` (unit 2.4) the fourth,
  `transfers.test.ts` (unit 2.5) the fifth, `history.test.ts` (unit 2.6) the sixth, `attachments.test.ts`
  (unit 2.7) the seventh. `fx-rates.test.ts` (unit 3.2; the lookups since 3.3) has no cross-user test (the table has no owner);
  each test uses its own made-up base code (`Q..`), so tests never see each other's rows.
  `fixtures.ts` gives each test user an account per currency, since every transaction needs one.
- `tests/e2e/` — Playwright tests. Signed-in tests use the session saved by `auth.setup.ts` (in the
  git-ignored `tests/e2e/.auth/`) and skip when `E2E_USER_EMAIL` and `E2E_USER_PASSWORD` aren't set,
  as in CI. `E2E_PORT` runs them beside a dev server on port 3000. One development account serves every
  test, and its 2FA stays off; the owner's own account is kept for hand checks. The 2FA flow test
  (`two-factor-flow.spec.ts`, unit 1.4) turns 2FA on and off on it with codes from `tests/e2e/totp.ts`,
  records no trace, screenshot or video, and runs in its own Playwright project after all the others,
  because turning 2FA on signs out the account's other sessions. Clean-up deletes test accounts with their
  history (`deleteAccounts` ticks "Also delete its transactions", unit 2.5), so nothing stays hidden in
  development. In the Add transaction dialog both tabs' forms are in the document, so look fields up
  by a unique label or ID, or with `.filter({ visible: true })`: `getByLabel` also finds hidden fields.
  Accessible names turn a non-breaking space into a plain one.
- `vitest.config.mts`, `playwright.config.ts` — Test runner config.
- `.github/workflows/` — CI.
- `context/` — Project specifications and progress tracking.
- `context/feature-specs/` — One spec per feature unit, written before the unit is built, grouped in a `phase-<n>/` folder per phase.
