# UI Context

This file is the source of truth for FinTrack's UI. It is based on the owner's two reference
images (sign-in page and dashboard shell, from the Purity UI Dashboard template) and refined
with the UI UX Pro Max skill. Where a skill suggestion conflicts with this file, this file wins.

## Theme

Minimalist and monochrome, in the Swiss style: clean, spacious, grid-based and high contrast.
The interface should feel calm, so the user's numbers stand out.

- **Monochrome first:** white surfaces, dark slate and near-black. There is no brand accent
  color.
- **Color carries meaning:** only state colors (error, warning, success) add hue.
- **Whitespace over containers:** separate content with spacing first, then thin borders.
  Avoid gradients and heavy shadows.
- **Soft, rounded shapes, in two sizes:** pill buttons on the sign-in and error pages, as in the
  reference; inside the app, compact controls with gently rounded corners, so content and figures
  stay the focus (owner's choice on 2026-11-24, from the Settings rework in unit 1.4).
- **Few elements per screen:** one primary action per view. Reach any core function with
  minimal clicks.
- **Quiet motion:** 150-250ms transitions on color and opacity for hover and state changes, and the
  Filters sheet's 250ms slide.
  No scroll animations. Respect `prefers-reduced-motion`. One exception: the sign-in panel's
  picture plays a one-time entrance animation on load (about 1.5s, then still); see Sign-In and
  Sign-Up.

The reference shows light mode only. Dark mode is derived from it and follows the system
setting. Release 2 adds a theme choice in settings.

## Colors

All components use these CSS custom properties, with no hardcoded hex values. There are two exceptions.
The Google "G" logo (`components/auth/google-logo.tsx`) keeps its brand colours in both modes because
Google's guidelines forbid recolouring it. The 2FA setup's QR code sits on a white tile (`bg-white`) in
both modes, because QR codes need dark modules on a light background to scan (unit 1.4). Map shadcn/ui's
semantic tokens (such as `--background`, `--primary` and `--sidebar`) to these in
`app/globals.css`.

Light values live in `:root`, and dark values in `@media (prefers-color-scheme: dark)`. This also
matches Tailwind's default `dark:` behavior, and needs no JavaScript or theme library. Phase 14 adds
a `.dark` class for the manual theme choice.

| Role                       | CSS Variable           | Light     | Dark      |
| -------------------------- | ---------------------- | --------- | --------- |
| Page background            | `--bg-base`            | `#FFFFFF` | `#0B0D11` |
| Surface (cards, sidebar)   | `--bg-surface`         | `#FFFFFF` | `#15181E` |
| Muted fill (inputs, hover) | `--bg-muted`           | `#F1F4F8` | `#1E222A` |
| Slate panel, active nav    | `--bg-inverse`         | `#373D49` | `#2A303A` |
| Primary text               | `--text-primary`       | `#171717` | `#F4F5F7` |
| Muted text, placeholders   | `--text-muted`         | `#5B6472` | `#A3ACB9` |
| Text on slate              | `--text-on-inverse`    | `#FFFFFF` | `#F4F5F7` |
| Muted text on slate        | `--text-on-inverse-muted` | `#CBD5E1` | `#CBD5E1` |
| Primary button             | `--action-primary`     | `#111111` | `#F4F5F7` |
| Text on primary button     | `--action-contrast`    | `#FFFFFF` | `#111111` |
| Border, divider            | `--border-default`     | `#E5E7EB` | `#2A303A` |
| Focus ring                 | `--focus-ring`         | `#373D49` | `#F4F5F7` |
| Main chart series          | `--chart-primary`      | `#373D49` | `#F4F5F7` |
| Comparison chart series    | `--chart-secondary`    | `#8A94A3` | `#7C8594` |
| Income in charts          | `--chart-income`       | `#0D8A80` | `#5EEAD4` |
| Expenses in charts        | `--chart-expenses`     | `#2F74D0` | `#5B9DF5` |
| Error / over budget        | `--state-error`        | `#B91C1C` | `#F87171` |
| Warning / nearing limit    | `--state-warning`      | `#B45309` | `#FBBF24` |
| Success                    | `--state-success`      | `#15803D` | `#4ADE80` |

Text pairs must meet WCAG AA at 4.5:1, and chart series and focus rings 3:1. Recheck any changed
color in both modes.

### Tailwind Utility Names

Use these color names with any Tailwind prefix, such as `bg-`, `text-`, `border-` or `stroke-`:

| Name                                  | Token                                          |
| ------------------------------------- | ---------------------------------------------- |
| `page`, `surface`, `fill`, `inverse`  | `--bg-base`, `--bg-surface`, `--bg-muted`, `--bg-inverse` |
| `ink`, `ink-muted`                    | `--text-primary`, `--text-muted`               |
| `on-inverse`, `on-inverse-muted`      | `--text-on-inverse`, `--text-on-inverse-muted` |
| `action`, `on-action`                 | `--action-primary`, `--action-contrast`        |
| `line`, `focus`                       | `--border-default`, `--focus-ring`             |
| `chart-primary`, `chart-secondary`    | `--chart-primary`, `--chart-secondary`         |
| `chart-income`, `chart-expenses`      | `--chart-income`, `--chart-expenses`           |
| `error`, `warning`, `success`         | `--state-error`, `--state-warning`, `--state-success` |

These names avoid `base`, which would clash with the `text-base` font size, and shadcn's own names
(`primary`, `muted`, `accent`, `border`, `ring`).

### shadcn/ui Variables

shadcn's semantic variables are defined once in `app/globals.css`, each pointing at a token above, so
they follow dark mode with no second copy. Generated components therefore use FinTrack colors.

| shadcn variable                                        | Token               |
| ------------------------------------------------------ | ------------------- |
| `--background`                                         | `--bg-base`         |
| `--card`, `--popover`, `--sidebar`                     | `--bg-surface`      |
| `--secondary`, `--muted`, `--accent`, `--sidebar-accent` | `--bg-muted`      |
| `--sidebar-primary`                                    | `--bg-inverse`      |
| `--foreground` and the `*-foreground` variables of the above | `--text-primary` |
| `--muted-foreground`                                   | `--text-muted`      |
| `--sidebar-primary-foreground`                         | `--text-on-inverse` |
| `--primary`, `--primary-foreground`                    | `--action-primary`, `--action-contrast` |
| `--destructive`                                        | `--state-error`     |
| `--border`, `--input`, `--sidebar-border`              | `--border-default`  |
| `--ring`, `--sidebar-ring`                             | `--focus-ring`      |
| `--chart-1`, `--chart-2`                               | `--chart-primary`, `--chart-secondary` |

`--chart-3` to `--chart-5` are not defined yet; Phase 5 decides them. shadcn's `--radius-*` overrides
are removed, so Tailwind's built-in radius classes keep their standard sizes. `--radius` stays at
`0.5rem` only for generated components that read it.

## Typography

| Role      | Font       | Variable      |
| --------- | ---------- | ------------- |
| UI text   | Geist Sans | `--font-sans` |
| Code/mono | Geist Mono | `--font-mono` |

`app/layout.tsx` loads these as `--font-geist-sans` and `--font-geist-mono`. Map them to the
variables above in the Tailwind theme.

- **Sizes:** `text-sm` for body and tables; `text-[13px]` for sidebar navigation; `text-xl` or `text-2xl` for page titles;
  `text-2xl` or `text-3xl` for key totals; `text-4xl` for the sign-in panel heading.
- **Minimum:** 12px for any text, including helper links and breadcrumbs.
- **Inputs:** `text-sm` at every width (owner's choice on 2026-11-27, replacing `text-base` on phones). iOS
  Safari zooms in on a field under 16px, so `IosInputZoomGuard` (`components/layout/`, root layout) adds `maximum-scale=1` to the
  viewport on iOS only, where pinch zoom still works; other browsers never get it (Android's Chrome would
  block pinch zoom).
- **Weights:** `font-normal` for body, `font-medium` for labels and navigation, and
  `font-semibold` for titles and key totals.
- **Numbers:** `tabular-nums` on all money and numeric columns.

## Border Radius

| Context                                                        | Class          |
| -------------------------------------------------------------- | -------------- |
| Inputs, small UI, state tags, the setup key box                | `rounded-md`   |
| Navigation items and icon tiles                                | `rounded-lg`   |
| In-app buttons and icon buttons, inner panels, the QR tile     | `rounded-lg`   |
| In-app cards (every page, owner's request 2026-12-21)          | `rounded-lg`   |
| Dialogs and the status toast (they float above the page)       | `rounded-xl`   |
| Sign-in picture cards (decorative)                             | `rounded-2xl`  |
| Buttons on sign-in and error pages, the Google button, avatar  | `rounded-full` |

One scale for every app page, so pages stay consistent; a new page doesn't add its own radius.

## Elevation

Flat by default. Cards use a 1px border. The only shadow is a faint one on small floating
elements, such as social buttons, navigation icon tiles and menus (`shadow-sm` in light mode). In
dark mode, these use a border instead.

## Component Library

shadcn/ui on top of Tailwind. Components live in `components/ui/`. Use the CLI to add new
components rather than writing them from scratch, and restyle through tokens rather than editing
generated files. Use shadcn's `Sidebar` with `SidebarProvider` at the layout level for the app
navigation.

- **Primary button:** `--action-primary` fill and `font-medium`. Use one per view. On sign-in and
  error pages it is `rounded-full`, `h-11` and full width. Inside the app it is `rounded-lg`, as wide
  as its label, and `h-11` (44px) on phones but `h-9` (36px) from `sm` up.
- **Secondary buttons:** outline or ghost, with the same shape and size rules as the primary button.
- **Destructive buttons** (such as Turn off): a quiet outline with a `--border-default` border and
  `--state-error` text, whose border turns `--state-error` on hover. Never a filled red button. The
  label says what it does.
- **Inputs:** `--bg-muted` fill with no resting border, `rounded-md`, `h-11`, with a visible label
  above and a 2px `--focus-ring` on focus. On error, add a `--state-error` border.
- **Forms:** one column, with labels never replaced by placeholders, and errors directly under the
  field. Submit buttons show loading and then a success or error result.
- **Cards:** surface color, 1px border and `rounded-lg` inside the app.
- **Tables:** thin row dividers, with no zebra stripes or vertical borders.
- **Empty states:** one short sentence and one action.
- **Focus:** always visible on interactive elements, with a 2px ring and 2px offset.
- **Clickable elements:** `cursor-pointer`, with a hover state.

## Layout Patterns

### Sign-In and Sign-Up

- **Desktop:** a 50/50 split at full viewport height.
- **Left panel:** `--bg-inverse`, with the FinTrack text wordmark at top left. Below it, a centred
  column (`max-w-sm`, text left-aligned) holds "Welcome to FinTrack!" and one short supporting line
  ("Your income, spending and goals, all in one calm place."), then, further down, a picture
  (`max-w-lg`, 6:5) of a laptop showing a small FinTrack dashboard, in front of two chart cards that it
  partly covers (owner's choice on 2026-11-19, replacing unit 1.1a's line illustration):
  - **Laptop:** drawn with CSS; bezel `--text-primary` (light) or `--bg-surface` with a border (dark),
    base `--text-on-inverse-muted`. The screen follows the app shell and the planned dashboard:
    sidebar with the active item, page header and avatar, four summary tiles, a balance area chart and
    budget bars (one in `--state-warning`). Text is drawn as bars, so none falls under 12px; sizes use
    container units so it scales with the panel.
  - **Cards (right, behind):** surface cards, 1px border, `rounded-2xl`: income against spending (line
    chart, solid `--chart-primary` and dashed `--chart-secondary`) and spending by category (sorted
    horizontal bars on a `--bg-muted` track).
  - **Charts:** shadcn charts (Recharts), sample figures only, no tooltips, `accessibilityLayer` off.
  - **Motion:** once on load, the laptop fades up, the cards slide in from the right (150ms and 300ms
    later), and the charts draw in (from about 300 to 1700ms). Then everything is still. With reduced
    motion it appears without moving.
  - **Loading and access:** `components/auth/auth-showcase-loader.tsx` loads the picture
    (`auth-showcase.tsx`) only in the browser at `md` and wider, so phones never download Recharts and
    the auth pages stay static; its box keeps its size first, so nothing shifts. The wrapper is
    `aria-hidden` and `inert`: decorative and never focusable.
- **Right panel:** a centered column about 384px wide (`max-w-sm`), shared by every auth page.
  - **Sign in:** "Welcome back!" with "Sign in to see your income, spending and goals.", Email and
    Password fields, "Forgot password?" right-aligned below the Password field (after any field error),
    a full-width sign-in button, the "or continue with" divider, the round Google button, then
    "Don't have an account? Sign up", centred.
  - **Sign up:** "Create your account" with "Get started in just a few minutes. We'll email you a link
    to confirm your account.", then the form, divider, Google button and "Already have an account? Sign
    in", centred.
  - Updated to follow the owner's reference more closely on 2026-11-19 (unit 1.3).
- **Placeholders:** short hints in addition to the visible labels ("Type your email", "Type your
  password", "Create a password", "Type your password again"), in `--text-muted`.
- **Password fields:** a show/hide button inside the field, with an accessible name ("Show password" /
  "Hide password"). New-password fields show the rule as helper text under the field.
- **Form errors:** field errors under the field, checked on submit and then as the user types, never on
  blur (an error appearing on blur shifts the centred form and makes the next click miss); a form-level error (such as a wrong password) in a
  bordered `--state-error` alert above the fields, with an icon, announced and focused when it appears.
- **Clean URLs:** the auth layout removes Supabase's `#error=…` fragment from the address bar
  (`ClearAuthErrorHash`, unit 1.1b), so the URL never contradicts the page.
- **Split point:** the 50/50 layout starts at `md` (768px).
- **Google button:** a round icon-only button, centred (`socialButtonClass`): `size-12` (48px),
  `rounded-full`, `--bg-surface` with a 1px `--border-default` border, `shadow-sm` in light mode only, a
  `--bg-muted` hover and the Google "G" logo (`h-5 w-5`). Its accessible name and hover tooltip are
  "Continue with Google" (unit 1.3). While it or the email form is working, both are disabled; the
  pressed Google button shows a spinner in place of the logo, and its name becomes "Redirecting to
  Google…". Its errors use the form's alert. Owner's choice on 2026-11-19, matching the reference; it
  replaces the full-width labelled button first built in unit 1.3.
- **Divider:** "or continue with" in `text-xs` muted text between two thin `--border-default` lines.
- **Phones:** the left panel is hidden, and the logo sits above the form.
- **Copy:** real product text, never placeholder text.

### App Shell

- **Sidebar:** fixed, `w-60` (`--sidebar-width: 15rem`), on `--bg-surface`, separated from content by
  whitespace rather than a border. The logo sits at the top with a faint divider below it. Until a
  logo file exists, the logo is a "FinTrack" text wordmark in `font-semibold`.
- **Active navigation item:** a `--bg-inverse` `rounded-lg` highlight with `--text-on-inverse` text, and a small
  `--bg-surface` icon tile holding a `--text-primary` icon. The icon is not slate, because slate is too
  dark against the tile in dark mode.
- **Inactive navigation item:** primary text, with the icon in a `--bg-surface` tile (`shadow-sm` in
  light mode, a `--border-default` border in dark mode), and a `--bg-muted` hover.
- **Item size:** at least `h-11`, always with an icon and text label.
- **Main navigation:** Dashboard, Transactions, Accounts (unit 2.4, Lucide `Wallet`), Budgets, Goals,
  Reports, Investments, Debts.
- **"ACCOUNT" group:** a small uppercase label, then Profile and Settings.
- **Help card:** a `--bg-inverse` card at the bottom of the sidebar with a white in-app button. Add it
  in Phase 16, when the help center exists, and never link to a missing page.
- **Sign out:** in the user menu, away from the main navigation.
- **Phones:** a compact top bar (`h-16`, sticky) with the menu button and the FinTrack wordmark on the
  left and, since the owner's UI change of 2026-12-01, the account menu's avatar at its right end, on the
  same line (it stays there while the page scrolls), its circle 36px (`size-9`) inside the 44px button,
  with the bell, the same size, 8px to its left (unit 6.2);
  the sidebar is a slide-over menu. At least 44px touch
  targets with 8px gaps.

### Page Header

- **Left:** a breadcrumb (such as "Home / Dashboard") in small text, with the current page in
  `font-medium`, and the page title below it. Sub-pages add their parent as a link ("Home / Transactions /
  <description>", `PageHeader`'s `parent`, unit 2.2). The breadcrumb shows from `md` only: on phones every
  page shows just its title, and a sub-page the Back button before it (Back Button, below; owner's UI
  change of 2026-12-01).
- **Right** (since unit 6.2, 8px apart): the **bell** and the avatar. No greeting or Settings icon (owner's UI
  change of 2026-12-27): Settings is in the sidebar and the name in the account menu. The avatar: a round `--bg-inverse`
  avatar with the email's first letter (`size-11`, accessible name "Account menu"), opening a menu with
  the email and "Sign out". Since unit 1.5 the avatar shows the display name's first letter (else the
  email's), and the menu shows the name (`font-medium`) above the email (muted, `text-xs`), or "Signed
  in as" and the email without a name; long names truncate. Signed-out browsers can't reach app pages
  (unit 1.2a), so there is no signed-out state. It streams in behind `Suspense` with a
  same-size skeleton. The app layout renders it once, so it stays in place across navigations: from `md`
  at the top right of the content area, aligned with the header's first row, where the page header reserves
  room for it (`HEADER_ROOM`: `md:pr-27`); on phones in the top bar (App Shell), so the
  title has the full width. Every app page starts with the page header.
- **The bell and the avatar match:** the same circle (44px; 36px inside a 44px target on phones), focus ring and
  hover (`opacity-80`). The bell's is `--bg-muted` with a `size-5` icon, the avatar's `--bg-inverse`.
- **Bell:** from `md` a button that opens the notifications panel (Notifications, below); on phones a link to the
  page. Unread ones show a `--action-primary` badge on the circle's top right edge (at least 20px, `text-xs`, a
  2px `--bg-base` ring): the number, "9+" past nine, none at zero. Its name has the true number ("Notifications, 12
  unread"), and a rise while the page is open is announced once ("13 unread notifications"), never on load.

### Back Button

Owner's UI change of 2026-12-01. Applies to every page reached from inside another page rather than from
the navigation (today a transaction's and an account's page; later units' detail pages too).

- **Phones only** (below `md`): a round 44px ghost button (`ArrowLeft`, `size-5`, accessible name "Back",
  `--bg-muted` hover, the focus ring) before the page title, its icon lined up with the page's left edge
  (`-ml-3`). Phones show no breadcrumb on any page; wider screens keep the breadcrumb and have no Back
  button. Pages from the navigation have no Back button.
- **Where it goes:** the page the person came from, when that is a FinTrack app page in the same tab
  (transaction → its account → Back → the transaction → Back → the list). Opened from a bookmark, a new tab
  or a link from elsewhere, it goes to the page's parent (`PageHeader`'s `parent.href`), never out of
  FinTrack.
- **How to get it:** pass `parent` to `PageHeader` (and to `DetailSkeleton`, whose loading state shows a
  working Back button too). Nothing else is needed.

### Dialogs and the Back Gesture

Owner's UI change of 2026-12-01. Every dialog keeps its ✕ (top right) on every screen size.

- The phone's back gesture (and Android's Back button, or the browser's Back) closes the open dialog and
  stays on the page; with one dialog over another (New account over Add transaction) it closes only the top
  one. A dialog closed any other way (✕, Cancel, Escape, a save) leaves nothing behind, so the next Back
  leaves the page as usual.
- While a delete is under way the dialog stays open, as with ✕ and Escape.
- The Filters sheet follows it too, and keeps the filters chosen in it (`keepAddress`).
- Every dialog follows this, through `useCloseOnBack` (code-standards.md → Next.js). The phone's slide-over
  menu doesn't yet (it closes as a menu link navigates, which the history entry would undo).

### Two-Factor Step (`/two-factor`)

- In the auth layout (brand panel at `md` and wider), unit 1.4. Heading "Enter your code", subtitle "Open
  your authenticator app and enter the 6-digit code for FinTrack."
- One field, **Authentication code** (`CodeInput`: numeric keypad, `one-time-code` autofill, placeholder
  "Type the 6-digit code", autofocused), one field rather than six boxes. The full-width primary
  **Verify** ("Verifying…"). Below, centred muted text "Not you, or can't use your app right now?" with a
  **Sign out** text button (a plain form, so it works without JavaScript).
- A wrong code shows the form alert ("That code didn't work. Check your authenticator app and try
  again.") and empties the field.

### Settings

- The page header "Settings", then one card per section (`rounded-lg`, 1px border, surface). Unit 1.4
  adds the first, **Security**: its `h2`, a divider, then the "Two-factor authentication" row.
- **The row:** the name with a state tag (`rounded-md`; text "On" on `--bg-inverse`, "Off" on
  `--bg-muted`; the word carries the meaning, not colour), one muted line, "Added <date>" (`Intl`, such
  as "23 Nov 2026") when on, and the action at the right (under the text on phones): **Set up**
  (primary) or **Turn off** (destructive), both in-app buttons sized to their label. The row streams in
  behind `Suspense` with a same-size skeleton.
- **Setup panel** (inside the card, `rounded-lg` border, steps capped at `max-w-md`): "Set up your
  authenticator app" (focused when it opens), then 1. the QR code (176px on a `rounded-lg` white tile with
  a 16px quiet zone) and "Can't scan it? Enter this setup key instead:" with the key in `font-mono`,
  grouped in fours, selectable, in a `rounded-md` box, and a square `rounded-lg` **Copy setup key** icon
  button (44px on phones, 36px from `sm` up; announces "Setup key copied"); 2. the **Code** field with
  **Turn on** (primary) and **Cancel** (outline). On phones the buttons stack, primary on top.
- **Turn-off dialog:** shadcn `Dialog` (`rounded-xl`) with title "Turn off two-factor authentication?",
  one line, the **Code** field, **Cancel** (outline) and **Turn off** (destructive), right-aligned from
  `sm` up.
- **Notifications** (unit 6.3, `#notifications`): a second card with its own **Save**, behaving as the Profile page's form
  (owner's choice, 2026-12-29: moved here from Profile).
  Two rows, each a label and a muted `text-xs` helper with a `Switch` at the right: **Budget alerts** ("When spending
  reaches a budget's alert level or goes over its limit.", on by default) and **Large transactions** ("When an income
  or expense is above an amount you choose.", off by default). While the second is on, an **Amount** field with the
  preferred currency as its suffix ("In your preferred currency, SGD. Other currencies are converted at the entry's
  date."). With an amount set, Profile's currency helper names it among what a change converts.
- **Switch** (shadcn): 32 by 18px in a 44px target; `--action-primary` when on, `--text-muted` when off, because the
  generated off track is too faint to see (about 1.2:1).

### Profile

- The page header "Profile", then one card, **Personal details** (same card as Settings: `rounded-lg`, 1px
  border, surface, `h2`, divider), unit 1.5. Its content is capped at `max-w-md`.
- **Email:** text, not a field ("Email" label, the address, then muted `text-xs` "You sign in with this
  email.").
- **Display name** (optional): placeholder "Type your name", helper "Shown in your account menu.",
  at most 50 characters.
- **Preferred currency:** shadcn `NativeSelect` (a native `<select>`, so phones use their own picker),
  restyled from its wrapper to match the inputs (`--bg-muted` fill, no resting border, `rounded-md`,
  `h-11`, `text-sm`). Options read "SGD – Singapore Dollar", sorted by code. Helper:
  "FinTrack shows totals in this currency. Your transactions keep their own currency and are converted at
  the European Central Bank's daily reference rates: each entry at its date's rate, each account balance at
  the latest rate." This is the one place that names the rates (the owner's change of 2026-12-23, during
  5.3's hand checks); converted figures elsewhere carry no rate or rate date. With budgets (unit 6.1) it
  adds "Changing it also converts your budget limit at the latest rate." ("your 3 budget limits" for more).
  A change that can't convert every limit is refused under the field ("Can't change the currency: no recent
  exchange rate from SGD to PHP. Your budgets need one." or "… the Rent budget would be too large in EUR."),
  and one crossing a change in another tab asks to reload.
- **Save:** the in-app primary button ("Saving…" while busy). After a save, a polite status "Saved" with
  a `--state-success` check icon appears beside it for about 4 seconds; the word carries the meaning.
  Errors follow the form rules (field errors under the field; the form alert for a failed save).
- The form streams in behind `Suspense` with a same-size skeleton; the page shell is static.

### Transactions

Units 2.2, 2.3 (categories and tags) and 2.4 (accounts); since the owner's UI change of 2026-11-29 each
transaction has its own page, with Edit in a dialog. Since unit 2.6 the list is the full history with
filters and paging; rows are unchanged.

- **List page:** the page header "Transactions"; a toolbar with the in-app primary **Add transaction**
  (`Plus` icon) on the right from `sm` up (full width on phones). Since unit 4.1a an outline **Recurring**
  link (`Repeat` icon) sits before it from `sm` up and under it on phones; the empty state shows both. Below, one card of rows with thin dividers,
  latest date first, 50 rows a page (transfers' rows included).
- **Result line:** under the toolbar, on one row. Left: muted `text-xs`, polite live region, "312 transactions
  and transfers", or "12 match your filters" with a **Clear filters** text button (44px tall on phones) that
  returns to plain `/transactions`. Right: the small outline **Filters** button (`SlidersHorizontal`,
  `text-xs`, "Filters · 2" with active filters; 36px tall on phones with a 44px touch area, 32px from `sm`).
- **Totals** (unit 3.3): under the result line, above the rows, when any income or expense matches (on
  every page, not just the one shown; transfers never count; the transfer fee does). A definition list on one
  wrapping row, "Income SGD 4,210.00 · Expenses SGD 3,118.45" (muted `text-sm` labels, `font-medium`
  `tabular-nums` figures, only the types that matched), in the preferred currency with each entry at its own
  date's rate; under it, only when some entries had no rate, a muted `text-xs` "Leaves out 3 entries with no
  exchange rate." No rate line (the owner's change of 2026-12-23: the Profile page names the rates). A region named "Totals"; it dims with the rows while a change
  loads.
- **Filters sheet** (unit 2.6; owner's UI change of 2026-12-02, at every width): shadcn `Sheet`, "Filters",
  that slides its whole width in from the right (250ms `ease-out`; out in 150ms `ease-in`; none with reduced motion),
  up to `sm:max-w-sm`, leaving 48px of the page in view on phones. The fields scroll, one column, From and
  To side by side from `sm`: **Search** (`Search` icon inside, "Description or note"), **Type**, **Account**
  (active, then "Archived" and "Deleted" groups, "<name> · <CUR>"), **Date** (All dates, This month, Last
  month, Last 3 months, This year, Last year, Custom range), **From**, **To**, **Category** (grouped
  Expense/Income with All types; disabled with Transfers) and **Tag** (disabled with Transfers). IDs
  `history-*`. A fixed footer: the result line (polite), **Clear filters** (outline) and **Show results**
  (primary, closes); at 480px tall or less the whole sheet scrolls under its title instead. **Close** (`X`) is
  44px on phones, 32px from `sm`. Only the sheet's line announces while it is open. Focus starts on the sheet, not Search (no phone keyboard), and returns to Filters. A
  change applies at once and replaces the address; Search on Enter, blur or close. Back closes the sheet and
  keeps the filters. From after To: "Choose a date on or after From." under To. While a change loads, the
  rows and the sheet's result line dim (`opacity-60`, `aria-busy`).
- **Pager** (more than one page): a `nav` "Pages" with outline **Previous** and **Next** links
  (`ChevronLeft`/`ChevronRight`; icon-only with a screen-reader label on phones, 44px; `h-9` from `sm`) and
  "Showing 51–100 of 312" (`tabular-nums`) between them; a missing end is a disabled button.
- **No match:** in the card, "No transactions match these filters." and a **Clear filters** link.
- **Row:** one link to the transaction's page (at least 56px tall, `--bg-muted` hover, inset focus ring), with an
  accessible name such as "Weekly shop, expense, Groceries, Cash, -SGD 45.00, 27 Nov 2026" (the category
  only when there is one). Left: the description (`font-medium`, truncated), then the date ("27 Nov 2026",
  `en-GB`), "Expense" or "Income", the category and the account ("27 Nov 2026 · Expense · Groceries ·
  Cash") in muted `text-xs`, truncated on one line. Tags aren't on the rows (unit 2.3, Question F); they show on the transaction's page. Right: the amount, `tabular-nums`, an expense with a minus sign and an income with a plus
  sign, both in `--text-primary` (the sign and the word carry the meaning). The same row on phones.
- **Paperclip** (unit 2.7, Question E): a row whose entry has receipts shows a `Paperclip` (`h-3.5 w-3.5`,
  muted, decorative) after its muted line; both rows of a transfer show it, a fee's row doesn't. The row's
  accessible name adds "1 receipt" or "2 receipts". Nothing else on the rows changes.
- **Transfer rows** (unit 2.5, owner's answer G): each transfer is two rows, laid out like a transaction
  row and both linking to the transfer's page, sent first. The sent row, on the From account: "Sent to
  <To>", muted "27 Nov 2026 · Transfer · <From>" (then " · <note>"), and the amount sent with a minus. The
  received row, on the To account: "Received from <From>", muted "… · Transfer · <To>", and the amount
  received with a plus, in To's currency. The signs only show direction; no total counts a transfer. A
  side whose account was deleted with its history has no row, and the other row names "a deleted
  account". A fee is its own "Transfer fee" expense row, right after its transfer's rows.
- **Deleted accounts** (unit 2.5, F1): an entry on an account deleted without its history shows the name
  as "<name> (deleted)" in rows and option labels, and as plain text with "(deleted)" on an entry's page
  (its account page is gone).
- **Empty state:** "No transactions yet." and **Add transaction**, in the card; the toolbar's button is
  left out.
- **Status (list):** "Transaction added." or "Transfer added." with the refreshed list, after the Add
  dialog saves; "Transaction deleted." or "Transfer deleted." from the `?done=` parameter after a delete on a transaction's page, which the
  page removes through Next.js's router.
- **Status messages, app-wide** (owner's UI changes of 2026-11-29 and 2026-11-30;
  `components/status/status-message.tsx`): a small pop-up, fixed in the lower right from `sm` up
  (`right-6`, `bottom-6`, up to `max-w-sm`) and across the bottom on phones (`inset-x-4`, clear of the home
  indicator), `z-50`: `rounded-xl`, 1px `--border-default`, `--bg-surface`, `shadow-sm` in light mode only,
  a `--state-success` check, the message in `text-sm` `--text-primary`, and a **Dismiss message** icon
  button (`X`, 44px on phones, 32px from `sm`). It slides up and fades in over 200ms (none with reduced
  motion), hides by itself after 6 seconds or at once on Dismiss, and clears when the user leaves the
  page, so a later visit, a page kept by Cache Components or a reload never shows an old one. The polite
  live region is always rendered, so screen readers announce a message as it appears. Errors stay inline
  (`FormAlert`).
- **Add dialog** (owner's UI change of 2026-11-30, as Add account on Accounts; `/transactions/new`
  redirects to the list): **Add transaction** (the toolbar's, or the empty state's) opens a shadcn
  `Dialog` ("Add transaction", `rounded-xl`, `sm:max-w-xl`, scrolls inside on short screens) with the
  form: **Type**, **Account**, **Amount**, **Date**, **Category**, **Description**, **Tags** (no Currency
  select since unit 2.4); **Cancel** (outline) and the primary **Add transaction** on the right
  ("Saving…"; stacked on phones, primary on top). After a save the dialog closes and "Transaction added."
  pops up with the refreshed list. New account opens its dialog on top, and the new account is offered
  the next time too.
- **Add dialog's tabs** (unit 2.5, Question A): the Type control has three options, **Expense**,
  **Income** and **Transfer** (`w-80` from `sm`), above the form. Transfer swaps in the transfer form;
  the dialog title stays "Add transaction". Switching keeps the draft: Account ↔ From, Amount and Date
  carry over; Category, Description and Tags stay with Expense and Income; To, Amount received, Fee and
  Note stay with Transfer, and each comes back with its tab.
- **Transfer form** (one column): **From** and **To** (the Account field, each with **New account**; To
  never offers From's account, and choosing it in From clears To), **Amount** (From's currency as the
  suffix), **Amount received** (only when the currencies differ; To's currency as the suffix; helper
  "What arrived in <To>, after any conversion."), **Fee (optional)** (From's currency; helper "Saved as
  an expense on <From>."), **Date**, **Note (optional)** (placeholder "Such as Credit card payment", at
  most 100 characters); **Cancel** and **Add transfer** / **Save changes**. Field IDs `transfer-*` and
  `edit-transfer-*`.
- **Transfer page** (`/transactions/transfers/<id>`, unit 2.5): the header "Transfer" (also the tab
  title), with the Transactions breadcrumb; the toolbar's **Edit** (left out when a side is missing) and
  **Delete**. One card: "Amount" over the amount sent with no sign, then From and To (links to the
  accounts, "(archived)" after an archived one; a deleted one as plain text with "(deleted)"; a missing
  side as "Deleted account"), Amount received (across currencies), Fee (a link to the fee's page, or
  "None"), Date and Note ("None"). **Edit transfer** is the transfer form in a dialog, Save changes off
  until a field differs. **Delete this transfer?**: "It's removed for good, with its fee, and both
  accounts' balances change. This can't be undone." ("the remaining account's balance changes" with a
  side missing); the transfer, its two sides and its fee go together.
- **A fee's page:** as any transaction's, with no Edit or Delete; under the card, "This fee belongs to a
  transfer." (`ArrowLeftRight`) and a **View transfer** link.
- **An entry added by a recurring rule** (unit 4.1b): under its cards, a muted `text-sm` line, "Repeats
  every month on day 25." (`Repeat`), and a **View recurring transaction** link to the rule's page. An
  entry whose rule was deleted shows nothing. History rows don't change.
- **Escape in the transaction dialogs:** with the tag suggestions open, Escape closes only the list; the
  dialog and the draft stay. Escape again closes the dialog.
- **Transaction page** (`/transactions/<id>`, owner's UI change of 2026-11-29; the old `/edit` address
  redirects here): the description as the header, with the Transactions breadcrumb; a toolbar with, on the
  right from `sm` up (stacked full width on phones), an outline
  **Edit** (`Pencil`) and the destructive outline **Delete** (`Trash2`). Then one card: "Amount" (muted
  `text-xs`) over the signed amount (`text-2xl`, `font-semibold`, `tabular-nums`), then a definition list,
  two columns from `sm` (labels muted `text-xs`, values `text-sm`): Type, Date, Account (an underlined link
  to the account's page, "(archived)" after an archived one), Category and Tags (small `--bg-muted` chips),
  "None" in muted text when empty. The tab title is "Transaction", never the description.
- **Edit dialog:** shadcn `Dialog` ("Edit transaction", `rounded-xl`, `sm:max-w-xl`, scrolls inside on
  short screens) holding the same form as the Add dialog, with the saved values; **Cancel** (outline) and
  **Save changes** on the right ("Saving…"; stacked on phones, Save on top). **Save changes** is disabled
  until a field differs from the saved values, and again if they're changed back (owner's hand check,
  2026-11-27). New account opens its dialog on top. After a save the dialog closes, and "Changes saved."
  shows with the refreshed page. The dialog's fields have their own IDs (`edit-transaction-*`), because the
  list's Add form can be in the document too, on a kept page.
- **Type control:** "Expense" and "Income" (plus "Transfer" in the Add dialog) as a segmented control: native radios in a `fieldset` (legend
  "Type"), one `rounded-md` `--bg-muted` track (`h-11`, full width on phones, `w-64` from `sm`), each option
  `rounded-sm`; the chosen one in `--action-primary` with `--action-contrast` text (slate was too close to
  the track in dark mode), the others with a `--bg-surface` hover. Starts at Expense.
- **Account** (unit 2.4, required): a `NativeSelect` (`selectClass`, full width on phones, `w-72` from
  `sm`): "Choose an account" (not selectable once another is chosen), then the active accounts
  alphabetically as "<name> · <CUR>"; in the Edit dialog an archived or deleted account in use is listed
  too, as "<name> · <CUR> (archived)" or "(deleted)". Beside it (under it on phones) an outline **New account** (`Plus`) opening
  the add-account dialog; the new account joins the list and is chosen, and the rest of the form keeps
  what was typed. A new transaction starts at the only active account when there is exactly one.
- **Amount** (unit 2.4): the Amount input (`w-72` from `sm`) with the chosen account's currency code as a
  muted suffix inside its right edge; no suffix and the placeholder 0.00 until an account is chosen.
- **Date:** a native `<input type="date">` styled as the inputs (`w-56` from `sm`), so phones use their own
  picker. A new transaction starts at the browser's today.
- **Repeat** (unit 4.1b, Question G; the Add dialog's Expense and Income tabs only, never Edit or
  Transfer): a native checkbox after Date (a 44px row on phones), off by default, with the muted `text-xs`
  helper "Tags and receipts stay with this entry; later entries get the rest." Ticked, the Recurring
  page's schedule fields follow (Repeats, Custom, Ends and the preview, IDs `transaction-repeat-*`); the
  Date is the start, so there is no Starts on, and the preview counts this entry as the first. Unticking
  keeps what was typed for the next tick; the fields stay when switching between Expense and Income.
  Messages: "A repeating entry starts today or later." (Date) and "This entry is the first; choose at
  least 2." (After). Status: "Transaction added. It repeats every month on day 25."
- **Description:** placeholder "What was it for?", at most 100 characters.
- **Category** (unit 2.3, optional): the Account select's style (`NativeSelect`, `selectClass`), full width
  on phones and `w-72` from `sm`, so phones use their own picker. **No category** first, then the chosen
  type's categories, alphabetical with Other last. Changing the type clears it back to No category.
- **Tags** (unit 2.3): the label "Tags", a standard input (placeholder "Add a tag", at most 30 characters)
  with the user's earlier tags as suggestions, and the helper "Press Enter or type a comma to add a tag. Up to 10." Enter, a comma or leaving the field adds
  the tag; Enter never submits the form; Backspace in the empty input removes the last tag. Added tags sit
  above the input as wrapping chips: each one button (`rounded-md`, `--bg-muted`, a `--border-default`
  hover, `text-sm`, the name truncated and an `X` icon), named "Remove tag <name>", at least 44px tall on
  phones and `h-8` from `sm`. A polite live region announces "Tag <name> added" and "removed". An eleventh
  tag or a bad name shows the field error at once.
- **Tag suggestions:** FinTrack's own list, not a native `<datalist>`, whose popup the browser draws and
  can't be styled (owner's hand check, 2026-11-27). An ARIA combobox: it opens as the user types (or on the
  down arrow) with up to 8 earlier tags containing the text, ignoring case (those starting with it first,
  added ones left out), under the input and sized to its longest name (`w-max`, at least `min-w-32`, never
  wider than the field): `rounded-lg`, 1px `--border-default`, `--bg-surface`, `p-1`, `shadow-sm` in light
  mode only. Each option `rounded-md`, `text-sm`, at least 44px tall on phones and `h-8` from `sm`, with a
  `--bg-muted` hover and highlight. Arrows move, Enter or a click adds, Escape closes.
- **Fresh forms:** the Add dialog starts empty each time it opens (at today's date, and at the only active
  account when there is exactly one); the Edit dialog starts from the saved values.
- **Delete** (the transaction's page): **Delete** opens a `Dialog`: "Delete this transaction?", "It's
  removed for good. This can't be undone.", **Cancel** (outline) and **Delete** (destructive, "Deleting…");
  then the list, with "Transaction deleted.". With receipts (unit 2.7): "It's removed for good, with its
  receipts. This can't be undone."; a transfer's delete dialog adds "with its receipts" the same way.
- **Receipts in the Add dialog** (unit 2.7): **Receipts (optional)**, last in each tab's form (not in the
  Edit dialogs): an outline **Choose files** button (`Paperclip`) over a native multiple file input, with
  the helper "JPEG, PNG, WebP or PDF, up to 5 MB each. Up to 5." Chosen files list below with name, size and
  a **Remove** icon button; a file the browser can already refuse gets its own line and isn't listed. They
  stay when the tab changes and go with whichever entry is added. Nothing uploads until the entry is
  saved: the submit button reads "Saving…", then "Uploading 1 of 2…", and the dialog can't close (✕,
  Escape, Back) meanwhile. Then "Transaction added." / "Transfer added.", or "Transaction added, but 1
  receipt wasn't uploaded. Add it from the transaction's page.".
- **Receipts card** (unit 2.7) on an income's, an expense's or a transfer's page, after the details card,
  never on a fee's: `h2` "Receipts" and an outline **Add receipt** (`Paperclip`; right-aligned from `sm`,
  full width on phones). Each row: `FileText` (PDF) or `Image` icon, muted; the file name as a button that
  opens the preview (truncated, underline on hover); "PDF · 240 KB" in muted `text-xs`; and a **Remove
  <name>** icon button (`Trash2`, 44px on phones, 36px from `sm`). Empty: "No receipts yet." Changes apply at
  once, separate from Edit. While uploading, a row reads "Uploading…" with a spinner (the rest "Waiting…"),
  announced politely; each refused or failed file gets its own line in the card's `FormAlert` (which keeps
  line breaks). At 5 receipts **Add receipt** is off, with "A transaction can have at most 5 receipts." (or
  "A transfer …") under it. **Remove** asks first: "Remove this receipt?", "<name> is removed for good. This
  can't be undone.", **Cancel** and **Remove** (destructive, "Removing…"). Status: "Receipt added.", "2
  receipts added." or "Receipt removed.".
- **Receipt preview** (unit 2.7, Question D): a `Dialog` titled with the file name, `max-w-3xl` from `sm`,
  nearly full screen on phones; Back closes it, not the page. An image shows as large as fits
  (`object-contain`, at most about 70% of the screen's height, never scrolling sideways), with a spinner
  while it loads and, on failure, "This receipt couldn't be loaded." with an outline **Try again**, plus
  **Open in new tab**
  (outline, `ExternalLink`). A PDF shows a `FileText` icon, the name, "PDF · 240 KB", "PDFs open in a new
  tab." and **Open PDF** (primary). Images are a plain `<img referrerPolicy="no-referrer">`, not
  `next/image` (private, short-lived); the links are plain `<a target="_blank" rel="noopener noreferrer">`,
  never `Link`, so nothing is prefetched. All point at `/transactions/attachments/<id>`.
- The list and the forms stream in behind `Suspense` with same-size skeletons; the page shells are static.
  A transaction's or account's page streams in whole (its title is its data), with the breadcrumb up to
  the list (the Back button on phones) and placeholders meanwhile.

### Recurring

Unit 4.1a. Rules repeat an income or expense; nothing is posted until unit 4.2. Reached only from the
Transactions page's **Recurring** button; no navigation item.

- **Recurring page** (`/transactions/recurring`): the header "Recurring" with the Transactions breadcrumb
  (the Back button on phones); the primary **Add recurring transaction** (full width on phones). One card
  of rows with thin dividers: active rules by next date, then paused, then ended. Each row is one link (as
  a transaction row): the description (`font-medium`, truncated) over a muted `text-xs` line "Every month on
  day 25 · Expense · Groceries · Cash"; on the right the signed amount (`tabular-nums`) over "Next 25 Dec
  2026", "Paused" or "Ended", in words, never colour alone. Empty: "No recurring transactions yet." and the
  Add button.
- **Rule form** (the Add and Edit dialogs, "Add recurring transaction" / "Edit recurring transaction"):
  Type, Account (with New account), Amount, Description, Category, **Starts on** (today in Singapore by
  default), then the schedule fields:
  - **Repeats:** a native select: Every week, Every 2 weeks, Every month, Every year, Custom. Custom shows
    "Every [N] [days / weeks / months]" on one row (a `w-20` number input and a select; both labelled for
    screen readers).
  - **Ends:** radios (`accent-action`, 44px rows on phones) **Never**, **On a date** (a date input beside
    it) and **After** (a number input and "times").
  - **Preview:** one muted `text-xs` polite live region: "Next: 25 Dec 2026, 25 Jan 2027, 25 Feb 2027",
    then "In shorter months, it falls on the last day." and "Last on 25 Nov 2027 if never paused." when
    they apply.
  - A muted note "Each entry is added on its date.", then Cancel and the primary button. Field IDs
    `recurring-*` and `edit-recurring-*`.
- **A rule's page** (`/transactions/recurring/<id>`, tab title "Recurring transaction"): the description as
  the header; the toolbar's **Edit**, **Pause** or **Resume**, and **Delete**. One card: the signed amount
  with a "Paused" or "Ended" tag; Type, Repeats ("Every month on day 31 (the last day in shorter months)"),
  Starts, Ends ("Never", "31 Dec 2027" or "After 12 times (3 added)"), Next date, Account (a link) and
  Category. Under it, "Next dates": up to three (none while paused or ended). Pause and Resume act at once:
  "Paused." and "Resumed. Next on 25 Dec 2026." ("Resumed. Today's entry is added." when it was due today,
  unit 4.2); an archived account's rule can't resume (a form alert says why).
- **Delete dialog:** "Delete this recurring transaction?", "No more entries will be added. Entries already
  added stay as they are. This can't be undone."; then the Recurring page with "Recurring transaction
  deleted.". Other pop-ups: "Recurring transaction added." ("Recurring transaction added. Today's entry is
  added too." when it starts today, unit 4.2) and "Changes saved." (an edit that makes it due today adds
  today's entry without saying more; the next date shows the move).

### Budgets

Unit 6.1, by month since unit 6.5. Monthly spending limits, one per expense category, always in the preferred currency.
Each month keeps the limits it had.

- **Budgets page** (`/budgets`): the header "Budgets"; a toolbar with the month line ("December 2026 · 7 days
  left", "Last day of December 2026") and the primary **Add budget** (full width on phones; disabled with
  "Every spending category has a budget." when none is free). One card of rows with thin dividers, highest share
  first. Each row is one link to the budget's page: the category (`font-medium`) and "SGD 328.00 of SGD 400.00"
  (`tabular-nums`), the bar, then the usage line. The row's accessible name says it all ("Groceries, SGD 328.00
  of SGD 400.00, 82%, nearing limit"); the bar in a row is decorative. Under the card, the left-out note
  ("Leaves out 2 entries with no exchange rate."). Empty: "No budgets yet. Set a monthly limit for a spending
  category." and the Add button.
  - **Months (unit 6.5):** once there is a past month to show, the dashboard's compact **month** and **year** dropdowns come
    first in the toolbar (`/budgets?month=2026-11`), from the first month with a budget to this one. A finished month is for
    viewing: no month line, no Add, and each row opens that month's transactions in the category. With no budgets in the
    month: "No budgets for November 2026.".
  - **Total budget (unit 6.5):** a card above the rows: "Total budget", the spent amount (`text-base font-semibold`) "of SGD
    1,800.00", the bar (a `meter`, "Total spent"; slate up to the total, error past it, never warning), the usage line, "1
    category is over budget." when one is, and "Counts only categories with a budget." in muted `text-xs`.
  - A budget that doesn't repeat says **"This month only"** in muted `text-xs` on its row, and in the row's name.
- **Usage bar:** an `h-2` `rounded-full` track in `--bg-fill`; the fill is `--chart-primary` under the alert
  level, `--state-warning` from it, `--state-error` over the limit, capped at the full width. Never colour
  alone: the usage line says "Nearing limit" (warning triangle icon) or "Over budget" (alert circle icon),
  then "SGD 72.00 left · 82%" or "SGD 25.00 over · 106%". The percentage reads "100%" only at exactly the
  limit. On a budget's page the bar is `role="meter"` labelled "Spent this month", with the spoken value.
  Spending with no rate shows "Spending is not available." and no bar.
- **Budget form** (the Add and Edit dialogs, "Add budget" / "Edit budget", `sm:max-w-md`): **Category** (a
  native select of expense categories without a budget this month, "Choose a category" first; plain text when
  editing, since it can't be changed, unit 6.5), **Monthly limit** (the amount with the preferred currency's code as a
  read-only suffix; helper "In your preferred currency, SGD."), **Alert level** (a `w-20` number input and
  "%", 80 by default; helper "The bar turns amber from this share of the limit."), **Repeat every month** (unit 6.5: a
  `Switch` at the right, off when adding; its helper follows it: "This limit carries into later months until you change
  it." or "This budget is for December 2026 only."). Field IDs `budget-*` and
  `edit-budget-*`.
- **A budget's page** (`/budgets/<id>`, tab title "Budget"): the category as the header, the Budgets
  breadcrumb (Back on phones); the toolbar's **View transactions** (the history filtered to expenses in that
  category this month), **Edit** and **Delete**. One card: "This month · December 2026", the spent amount large
  with "of SGD 400.00", the meter and usage line; then Monthly limit, Alert level ("80%, at SGD 320.00"),
  Category and Repeats ("Every month" or "This month only"). A budget that has ended (unit 6.5) reads "Ended in November
  2026" with that month's figures, and has only View transactions.
- **Delete dialog:** "Delete this budget?", "Groceries has no limit from this month on. Earlier months keep
  their results, and your transactions don't change. This can't be undone."; **Delete budget** (destructive); then the Budgets page with "Budget deleted.".
  Other pop-ups: "Budget added." and "Changes saved.".

### Notifications

Unit 6.2. The user's alerts, newest first, opened from the bell; not in the sidebar.

- **Page** (`/notifications`, tab title "Notifications"): the **filter** (owner's UI change 2 of 2026-12-27), three
  tabs, **All**, **Unread** (`?show=unread`) and **Read** (`?show=read`), as links in `nav aria-label="Show"`, styled
  as the dashboard's period tabs; then a toolbar with "3 unread" or "All read" (muted `text-xs`) and
  the outline **Mark all as read** (`CheckCheck`, only when something is unread); one card of rows with thin
  dividers, always newest first; 50 a page with the history's pager, which keeps the filter. A filter with no match
  says "No unread notifications." or "No read notifications." in the card. Empty (no filter shown): "No notifications yet. Alerts about your budgets and large
  transactions will appear here.", with the outline link **Notification settings** to the card on Settings (unit 6.3).
- **Row** (at least 64px): the icon in a `size-8` `--bg-muted` tile, the title (a link stretched over the row), then
  the detail and the time in muted `text-xs`. Text wraps, never truncates. Unread: the whole row highlighted
  (`--bg-muted`, its icon tile `--bg-surface`), a `font-medium` title, a `size-2` `--action-primary` dot, and "unread"
  for screen readers. Opening one, or marking it as read, removes them all; only seeing it in a list doesn't.
- **Panel** (from `md`, owner's UI change of 2026-12-27): a 380px popover under the bell. "Notifications", "3 unread"
  or "All read" and **Mark all as read**; five rows without buttons, the **unread ones first**, then the read ones, each newest first; **View all**, which opens
  the page. It closes on a row, View all, Escape, a click outside and any page change. If it can't load: a message
  and **Try again**.
- **Wording and icons:** "Groceries is nearing its limit" (`TriangleAlert`, warning) and "Groceries is over budget"
  (`CircleAlert`, error), with "SGD 328.00 of SGD 400.00 spent in December 2026 · 82%"; "Large expense: Laptop"
  (`ArrowUpRight`) or "Large income: Salary" (`ArrowDownLeft`), with the signed amount.
- **Row buttons** (from `md`): two 36px ghost icon buttons at the right end, always visible, **Mark as unread** (`Mail`)
  or **Mark as read** (`MailOpen`), and **Delete** (`Trash2`, `--state-error` on hover). A tooltip above names each on
  hover and keyboard focus; it closes when the pointer leaves the icon, so it never covers the row above's. Accessible
  names add the title ("Delete: Groceries is over budget").
- **Row menu** (below `md`: `Ellipsis`, "Actions for <title>"): the same two, Delete in destructive text.
- **Both** work at once with no dialog, since no financial data is lost. Focus moves to
  the next row's same button when a row goes. Under Unread or Read, a row marked otherwise goes from the list, with
  "Marked as read." or "Marked as unread.". Pop-ups: "Notification deleted." and "All notifications marked as read.". A failure shows
  under the row: "Couldn't update this notification. Try again."

### Accounts

Unit 2.4, and the owner's UI change of 2026-11-29 (each account has its own page; rows no longer have a
menu). See `context/feature-specs/phase-2/2.4-accounts.md`.

- **Page:** the header "Accounts"; a toolbar with the in-app primary **Add account** (`Plus`) on the right
  from `sm` up (full width on phones), as on Transactions. Then one
  card of active accounts and, when some exist, an `h2` "Archived" (`text-base`, `font-semibold`) and a
  second card.
- **Total** (unit 3.3, Question F): above the active card, its own card (`rounded-lg`, `p-4 md:p-6`), a
  region named by its `h2` "Total of active accounts" (muted `text-xs`), the figure (`text-2xl`,
  `font-semibold`, `tabular-nums`, signed), with no rate line (the owner's change of 2026-12-23). Archived accounts are left out; no card without an active account. When
  a currency has no recent rate, no figure: "Can't show a total: no exchange rate for PHP since 20 Nov
  2026." (`text-sm`).
- **Row** (one link to the account's page, at least 64px tall, thin dividers, `--bg-muted` hover with the
  tile and tag turning `--bg-surface`, inset focus ring, accessible name such as "GCash, archived, E-wallet
  · PHP · 12 transactions, -₱250.00"): a `size-9` `rounded-lg` `--bg-muted` tile with the kind's
  Lucide icon (`Banknote`, `Landmark`, `CreditCard`, `Smartphone`, `Wallet`; decorative); the name
  (`font-medium`, truncated, an "Archived" state tag beside it in the archived card) over a muted `text-xs`
  line "Bank account · SGD · 12 transactions" ("No transactions", "1 transaction"); the balance on the
  right (`formatMoney`, `tabular-nums`, `--text-primary`, a negative with its minus sign).
- **Status (list):** "Account added." with the refreshed list; "Account deleted." or "Account and its
  transactions deleted." after a delete on an account's page (`?done=`). They hide as all status messages
  do (Transactions).
- **Account page** (`/accounts/<id>`): the name as the header, with the Accounts breadcrumb; a toolbar with,
  on the right from `sm` up (stacked full width on phones), first an outline **View transactions** link
  (`ListFilter`, unit 2.6) to the history filtered to the account, then the
  outline buttons the account allows: **Edit** (`Pencil`), **Archive** (`Archive`) and **Delete**
  (`Trash2`, destructive outline) when unused, for an active account; **Restore** (`ArchiveRestore`) and
  **Delete** for an archived one. The buttons are off while an archive or restore runs. Then one card: a
  `size-10` kind tile beside "Balance" (muted `text-xs`, with the "Archived" tag) over the balance
  (`text-2xl`, `font-semibold`, `tabular-nums`); then a definition list, two columns from `sm`: Kind,
  Currency ("SGD – Singapore Dollar"), Opening balance and Transactions ("12 transactions"; transfers are
  never counted on Accounts, unit 2.5's Question E). An active account with transactions or transfers
  shows "To delete this account, archive it first." under a divider in the card. Status: "Changes saved.", "Account archived.", "Account restored.", shown with the refreshed page.
  Unit 4.1b: an account with recurring transactions shows, under the card, a muted `text-sm` line with a
  `Repeat` icon and a link, "2 recurring transactions", to the Recurring page.
  The tab title is "Account", never the name. No list of the account's transactions (unit 2.6's
  filters).
- **Empty state:** "No accounts yet. Add the cash, cards and bank accounts you pay with." and **Add
  account**, in the card; the toolbar's button is left out.
- **Add and edit dialog** (shadcn `Dialog`, `rounded-xl`, `sm:max-w-md`, scrolls inside on short screens;
  shared with the transaction form): **Name** (placeholder "Such as BDO debit card"), **Kind** (starts at
  Bank account), **Currency** (starts at the preferred currency; disabled with the helper "Used by
  transactions or transfers, so it can't change." when used), **Opening balance** (`inputMode="text"` so phones offer
  a minus, placeholder 0.00, empty means zero, helper about starting with a minus for money owed);
  **Cancel** and **Add account** / **Save changes**. Dialog headers keep `pr-8`, so a long title never
  runs under the close button.
- **Delete dialog** (unit 2.5, owner's answers F, F1, F2 and F4): "Delete this account?", "<name> is
  removed from your accounts. Your other accounts keep their balances." Unused: **Cancel** and **Delete**.
  Archived with history (transactions or transfers): a native checkbox **Also delete its transactions**
  (unchecked, a 44px row on phones) with a muted line of what it covers ("12 transactions and 3
  transfers"), a note under it, "Account name: <name>" and **Type the account's name to confirm**,
  always. Unchecked, the note reads "They stay in your history, shown as “<name> (deleted)”." and the
  button **Delete account**; checked, the note says its income, expenses, fees and its side of each
  transfer are deleted for good while the other accounts keep their balances, and the button reads
  **Delete account and transactions**. Either button stays disabled until the name matches, ignoring case
  and surrounding spaces. **Cancel** keeps the account; a delete goes back to the list. Unit 4.1b: with
  recurring transactions, the description adds "Its 2 recurring transactions are deleted too." ("Its
  recurring transaction is deleted too." for one), whichever delete is chosen.
- **Archive notice** (unit 4.1b, Question H): **Archive** on an account with active recurring transactions
  (running, with a next date) first opens a `Dialog` (`rounded-xl`, `sm:max-w-sm`): "Archive <name>?",
  "It has 2 active recurring transactions. Archiving pauses them; nothing more is added to this account.",
  **Cancel** and the primary **Archive** ("Archiving…" with a spinner). Without active ones, Archive acts at
  once. Status: "Account archived. 2 recurring transactions paused." **Restore** resumes nothing; each rule
  is resumed on its own page.

### Status Pages (404 and Error)

- Standalone, with no sidebar or brand panel: a centred column about 320px wide (`max-w-80`), at full
  viewport height on `--bg-base`, with text centred (unit 1.2b, `components/status-page`).
- Top to bottom: the "FinTrack" wordmark; a short label in `text-sm font-medium` muted text ("Error
  404", "Error"); the title as the only `h1`, `text-2xl font-semibold`; one muted sentence; the actions;
  then, on error pages only, "Reference: <digest>" in `text-xs font-mono` muted text.
- Actions: one primary pill ("Go to home" on the 404, "Try again" on errors) and at most one outline
  pill ("Go to home"), both full width and `h-11`.
- No icon, illustration or state colour. Error pages focus their title when they appear.
- Inside the app shell (unit 2.2, `app/(app)/not-found.tsx` and `error.tsx`), the same content replaces the
  page body and keeps the sidebar, without the wordmark or a second `<main>`, starting below the account
  menu rather than centred in the viewport.

### Content

- **Scrollbars** (owner's request, 2026-12-30): a thumb only, with no track and no arrows, shown while scrolling and hidden
  about a second later. The page's is `components/layout/page-scrollbar.tsx` (6px, `ink-muted` at 60%, darker on hover,
  draggable): it floats over the page and takes no room, so long and short pages have the same margins and side panels reach
  the edge. Dialogs and wide tables show a thin one the same way. Touch screens, forced colours and pages without scripts
  keep the browser's own.

- **Container:** every page beside the sidebar shares one column in `app/(app)/layout.tsx`, up to
  `max-w-360` (1440px; smaller side margins at the owner's request, 2026-12-30: 1280px before, and 1536px was too wide on
  2026-12-21), with side padding of 12px on phones and 16px from `md`, and no horizontal page scroll.
  Text-heavy parts keep their own narrower widths (forms and details
  `max-w-md` to `max-w-xl`), as the UI UX Pro Max skill asks for readable line lengths. Check at 375, 768, 1024 and 1440px.
- **Dashboard:** a row of up to four summary figures, then the Breakdown, which
  holds every chart and list, the budgets message (unit 6.4) and the place for the goal summary (Phase 7). Tighter
  than other pages (owner's request, 2026-12-21): `gap-4` between the header, the summary and the Breakdown;
  `gap-2` between the tabs and the dropdowns, `gap-3` between them and the cards and under the Breakdown
  heading.
  - **Summary** (unit 5.1): a **period picker**, then four cards, then one muted `text-xs` line.
    - The picker (revision 1, 2026-12-17): three tabs, **Month** (the default, this month at `/dashboard`),
      **Year** (`?year=2026`) and **All time** (`?period=all`), as links in `nav aria-label="Period"`, styled
      like the Type control's track (`bg-fill`, the current one `bg-action text-on-action` with
      `aria-current="true"`), `h-11` and full width on phones, `h-9 sm:w-72` from `sm`. On the row **below the
      tabs** (owner's layout change, 2026-12-18): under Month, two `NativeSelect`s (`selectClass`, visually
      hidden labels "Month" and "Year"; side by side in two columns at 44px on phones; from `sm` smaller than
      the tabs: `sm:w-32` and `sm:w-24`, 32px tall, `text-xs`), a month ("January" … "December", only the months of the shown year that can be
      picked, January first) and a year (newest first); under Year, the year one alone. Both run from the
      earliest entry's month or year to the current one, never a future one; choosing one opens it
      (`?month=2026-11`; a new year keeps the month, moved into range), and without JavaScript a Show button
      submits it (`?m=11&y=2026`). All time has no dropdown. Beside the dropdowns, the range in muted `text-xs`, from
      `Intl`'s `formatRange` (thin spaces around the dash): "1 – 16 Dec 2026", "1 Jan – 16 Dec 2026",
      "3 Mar 2024 – 16 Dec 2026", or "1 Dec 2026" for one day; none for All time with nothing recorded. The
      row wraps, never scrolls sideways. A native select rather than shadcn's `Select` (which the UI UX Pro
      Max skill prefers) because every select in the app is native and phones get their own picker.
    - The cards: **Income**, **Expenses**, **Savings** and **Investments**, a `dl` in a grid (one column on
      phones, two from `sm`, four from `lg`). Each is `rounded-lg border border-line bg-surface px-4 py-3
      md:px-6 md:py-4` with `gap-2` (tighter top and bottom, owner's request, 2026-12-21):
      the label (`text-xs` muted) with a decorative Lucide icon in a `size-8` `bg-fill` tile on the right
      (`ArrowDownLeft`, `ArrowUpRight`, `PiggyBank`, `TrendingUp`), then the figure (`text-2xl
      font-semibold tabular-nums`). No colour carries meaning: negative savings read "-SGD 120.00".
    - The money cards are links to the Transactions page for the same dates (Income and Expenses with their
      Type), the figure's link stretched over the card (`hover:bg-fill`, focus ring on the card), named
      "Income this month, SGD 4,210.00. View transactions." ("in November 2026", "this year", "in 2025",
      "all time").
    - "Not available" (muted `text-sm`) replaces a figure whose every entry has no exchange rate, and
      Savings with it. **Investments** reads "No investments yet" the same way until Phase 9, and isn't a
      link.
    - The line under the cards: "Leaves out 3 entries with no exchange rate." when some had none, or "No
      income or expenses recorded this month yet." ("…in November 2026.", "…this year yet.", "…in 2025.",
      "No income or expenses recorded yet." for All time); otherwise nothing. No rate line (the owner's
      change of 2026-12-23).
  - **Budgets** (units 6.4 and 6.5), a card in the Breakdown, right of Expenses, kept short to fit there (owner's request,
    2026-12-30): the picker's month in words, or a year or All time with a chart. Rule-based text from the user's own entries.
    - **Top:** the `h3` "Budgets", the month line ("December 2026 · 1 day left"), "2026" or "All time" in muted `text-xs`, and
      **View all budgets** at the right.
    - **Headline** (`text-sm font-semibold`, a decorative 16px icon before it). Within every budget: "Well done! You're within
      all 5 budgets so far." (`PartyPopper`, success; "Congratulations! You stayed within all 5 budgets in December." on the
      last day). Some close: "You're within all 5 budgets so far. 1 is close to its limit." (`TriangleAlert`, warning). Over:
      "You're over budget in Groceries." (`CircleAlert`, error). Two budgets read "both budgets"; one is named. Never a
      congratulation when some spending had no exchange rate. No animation.
    - **Total budget:** as on the Budgets page, without its "Counts only…" line.
    - **At most three lines** after a divider, over first: the category (a link) with "SGD 45.00 over" at the right, and its
      facts on one muted `text-xs` line ("Went over on 18 Dec · Biggest day 12 Dec (SGD 210.00) · SGD 85.00 more than all of
      November"); then "Groceries is close to its limit: SGD 72.00 left, about SGD 24.00 a day." (`text-xs`). The rest are
      counted: "And 2 more over budget.", "And 1 more close to its limit.", "3 are close to their limits."
    - **Not part of your budget:** last, after a divider, when there is any: "**Not part of your budget:** SGD 320.00 in
      categories without a budget." (`text-xs`, neutral, no icon). It changes no result.
    - **A finished month:** told in the past ("You went over budget in Groceries in November."), with no close-to-limit lines;
      View all budgets opens that month, and a category's name opens its transactions.
    - **No budgets:** "No budgets yet. Set a monthly limit for a spending category." (or "No budgets for November 2026.",
      "No budgets in 2025.") and **Go to Budgets**.
    - **A year:** the headline "You stayed within budget in 9 of 11 months with a budget." (`CircleAlert`, error, when any was
      over; "Congratulations! …" with `PartyPopper` when none was), this month apart until it goes over ("December is within
      budget so far."); the total; the chart (176px tall, no visible title); the note of spending outside. The months over are
      named in the tooltip and the table.
    - **All time:** the same with a bar per year since the first budget; the table says "Over budget in 3 of 12 months".
    - **The chart:** always twelve slots for a year, even with one bar. A bar (up to 32px, 4px rounded top) in
      `--chart-primary`, or `--state-error` with a small warning triangle above it when any category went over; a short
      `--text-muted` line across it at the total budget. Its own legend in words. Tooltip: the month, Spent, Total budget and
      "Over in Groceries". Keyboard, focus ring and **Show as table** as the Trends; each row's month or year is a link to it.
  - **Breakdown** (unit 5.2): the `h2` "Breakdown" (`text-base font-semibold`), then (owner's request,
    2026-12-30; one column, two from `lg`) **Income and expenses by month** beside **Assets by account** in halves, then
    **Income** beside **Goals** ("Coming soon." until Phase 7) and **Expenses** beside **Budgets**, two parts to three. The categories'
    titles drop "by category" (owner's request, 2026-12-21). Each card is `rounded-lg border border-line
    bg-surface p-4 md:p-6`: an `h3` title (`text-sm font-semibold`), a muted `text-xs` line (the period's
    range, or "As of today"), then a list (the categories: no chart) or, for Assets, a donut (the card's full width, at least 240px tall and taller when one side has more labels than
    fit, a fixed ring 148px across with a band 24px thick; the total in `text-base font-semibold
    tabular-nums` stepping down to `text-sm`, `text-xs` and 10px for long amounts, with no caption under it;
    at most `max-w-xl` wide, centred), then muted `text-xs` notes. The ring has no legend: its slices are
    labelled beside it (see Charts).
    - **Expenses** and **Income** (by category) for the summary's period: the list's total is the card's
      own figure. "Others" holds entries with no category (transfer fees among them), the user's own "Other"
      category, and every category after the five largest. Named categories link to the Transactions page
      for the same dates, type and category; "Others" doesn't. "No expenses this month." ("in November
      2026", "this year", "in 2025", "No income yet." for All time) when there's nothing; "Not available"
      when every entry lacks a rate; "Leaves out 3 entries with no exchange rate." when some do.
    - **Assets by account**, as of today, whatever the period: active accounts with money in them at the
      latest rate, each linking to its page. Accounts that owe aren't slices: "Doesn't count 2 accounts that
      owe SGD 340.00."; "Leaves out 1 account with no exchange rate."; "No accounts with money in them yet."
      when there are none. No rate line (removed at the owner's request, 2026-12-21).
    - **Income** and **Expenses** are horizontal bars (owner's request, 2026-12-30, replacing the table): a `ul`, largest
      first, "Others" last. Each row is at least 44px: the name (truncated, the full name in `title`), the amount
      (`font-medium tabular-nums`) and the percentage (muted `text-xs`) at the right, over an 8px `rounded-full` bar on a
      `bg-fill` track, as long as its share of the total: `--chart-income` or `--chart-expenses`, "Others" in
      `--chart-secondary`. The bar is hidden from screen readers. A named category's name is a link stretched over its row
      (`hover:bg-page`, an inset focus ring), named "Food, SGD 1,310.00, 42%. View transactions."; "Others" isn't a link.
    - A ring slice's label is a link (named "Bank, SGD 7,153.00, 97%. View account.") with an underline on
      hover and a focus ring.
  - **Income and expenses by month** (unit 5.3), in the Breakdown left of Assets by account; its "Trends" heading was
    removed (owner's request, 2026-12-30): one card (`rounded-lg border border-line bg-surface p-4 md:p-6`, `gap-4`): the `h3` "Income and expenses
    by month" ("by year" when yearly), the trend's range in muted `text-xs` ("Jan – Dec 2026"), the legend
    (Income with a solid line swatch, Expenses with a dashed one), the chart (240px tall, 200px on phones),
    a `details` disclosure **"Show as table"** (closed), and a muted `text-xs` note only when entries were left out
    for having no rate (no rate line: the owner's change of 2026-12-23).
    - **The months** follow the period: Month → the 12 months ending with the chosen one (that month
      marked with dots and a dotted line); Year → that year's months; All time → every month since
      the first entry, by year past 24 months. Never before the first entry's month. The current month or year
      ends today and reads "to date" in the tooltip and the table.
    - **The chart** (the owner's sample, 2026-12-30): two smooth overlapping areas with vertical gradients, Income in
      `--chart-income` behind Expenses in `--chart-expenses`, Income's 2px edge solid and Expenses' dashed (`5 4`). The curve is
      monotone: it passes through every figure and never rises or dips past it. No dots but the chosen month's (and a month
      alone between gaps), a dotted line at the chosen month, no animation; the y-axis from zero with nice ticks in compact `Intl`
      currency ("SGD 4K"), a faint vertical line at every month; month labels "Jan", with the year on January and
      the first one ("Jan 2026"), thinned on phones so none overlap. A month with nothing is drawn at zero; a
      month whose every entry of a type has no rate is a gap. The tooltip (hover and keyboard) shows the month,
      then Income, Expenses and Savings, each with its swatch, in `tabular-nums`. One Tab stop (a `figure` with
      the summary as its name and a focus ring): focus shows the last month, Left and Right move, Home and End
      jump, Escape hides.
    - **The table:** caption visually hidden; Month | Income | Expenses | Savings, newest first, amounts
      right-aligned, `tabular-nums`, the category tables' 1px `border-line` column dividers; the month is a row
      header in plain text (no links, the owner's answer E: the period picker opens a month). It scrolls
      inside its own box if it must, never the page. In a card narrower than 448px (a container query) it is `text-xs` with
      8px cells and short month names that wrap.
    - **States:** no entries → "No income or expenses recorded yet."; fewer than four months or years → no
      chart, the table shown open with "The chart appears once there are four months to compare." ("years"
      when yearly); every entry without a rate → "Not available".
- **Lists:** a Filters button above the table, opening a sheet from the right. On phones, tables become stacked rows.
- **Create and edit:** a dialog for short forms and a separate page for longer ones. Transactions and
  transfers are added and edited in dialogs (owner's UI changes of 2026-11-29 and 2026-11-30; unit 2.2's
  pages redirect there). Receipts are added in the Add dialog or on the entry's page, never in Edit (unit
  2.7). There are no notes on incomes and expenses; the description serves (owner's decision, unit 2.7).
- **Modals:** centred, with a dimmed backdrop (shadcn's default adds a light blur), `rounded-xl`. Buttons
  are right-aligned from `sm` up; on phones they stack with the main action on top.
- **Spacing:** Tailwind's 4px scale, with `gap-6` to `gap-8` between sections.

## Reference Items Not Used

| In the reference                       | In FinTrack                                                  |
| -------------------------------------- | ------------------------------------------------------------ |
| Phone number sign-in                   | Email only; phone sign-in is out of scope                    |
| Apple and Facebook sign-in buttons     | Google only                                                  |
| Tables, Billing, RTL navigation items  | Replaced with FinTrack's features                            |
| Sign In and Sign Up in the sidebar     | Removed, as signed-in users don't need them                  |
| Filled icons                           | Lucide stroke icons                                          |
| Very small helper text                 | At least 12px, for readability                               |
| "Pages" breadcrumb root                | "Home", which is more meaningful                             |

## Money and Data Display

- Right-align amounts in tables.
- Format amounts and dates with `Intl`, using thousands separators and the currency's standard
  decimal places.
- Amounts print through `formatMoney` (unit 2.1): locale fixed at `en-US` until Phase 14, `Intl`'s own
  symbols (`$1,234.50` for USD, `A$`, `€`, `₱`, `¥`…; other currencies show the code with a no-break
  space, `SGD 1,234.50`), and the app's decimal places (none for HUF, IDR, ISK, JPY and KRW). A negative
  reads `-SGD 45.00`.
- **Amount and Currency fields** (`components/money/money-fields.tsx`): Amount is the standard input,
  `inputMode="decimal"`, `tabular-nums`, placeholder `0.00` (or `0`), never reformatted while typing;
  Currency is the Profile page's select ("SGD – Singapore Dollar"). Stacked on phones, side by side from
  `sm` up (`sm:grid-cols-[1fr_14rem]`). After a submit, changing the currency checks the amount again.
- Never convey meaning by color alone: expenses and negatives carry a minus sign, and budget states
  include text or an icon.
- For a foreign-currency transaction, show the original amount and the converted amount.
- No converted figure names its rate or rate date; the Profile page's Preferred currency helper is the one
  place that names the rates (the owner's change of 2026-12-23). Entries left out for having no rate are always said: "Leaves out 3 entries
  with no exchange rate."
- **Converted line** (unit 3.3, `components/money/converted-amount.tsx`): under the big amount on an
  account's or a transaction's page when its currency isn't the preferred one, a muted `text-xs` line "≈
  -SGD 45.20" (no rate date since 2026-12-23), the figure `font-medium` `--text-primary` `tabular-nums`, with the
  entry's own sign. "≈" is hidden from screen readers, which hear "About". With no usable rate: "No exchange
  rate for this date." (a transaction) or "No exchange rate available." (an account). Nothing in the
  preferred currency. History rows keep their original amounts only.
- Budget indicators use slate while under the alert level, warning when nearing the limit and error
  when over it.
- Reserve space for loading content with skeletons, to avoid layout shift.

## Charts

- Show one idea per chart, with a short title that states what it shows.
- Use `--chart-primary` for the main series and `--chart-secondary` for comparison. On line charts,
  also distinguish series by line style, such as solid and dashed.
- **Income and expenses** on the dashboard have their own colours (owner's request, 2026-12-30): `--chart-income` (teal) and
  `--chart-expenses` (blue), in the monthly area chart and the category bars, always named in words. At least 3:1 against
  `--bg-surface` and `--bg-muted`.
- Prefer lines or areas for trends, and sorted horizontal bars for categories. Avoid 3D effects and dual axes.
- **Pie and donut charts** (owner's request, unit 5.2, 2026-12-17): only for a part-to-whole of at most five
  named slices plus "Others", as a donut with the total in the hole, largest slice at 12 o'clock going
  clockwise, "Others" always last and grey (`--chart-secondary`), a 1px line of the card's colour between
  slices. Nothing is printed on the ring (owner's request, 2026-12-19). **Every slice is labelled** beside the
  ring (owner's request, 2026-12-21, replacing the legend and the hover-only pointer): a 1.5px line in the
  slice's colour from just outside the slice, out and then sideways to the chart's edge, with the name
  (`text-xs font-semibold`, truncated with "…" to the room beside the ring at its height) above the line and
  "₱200.00 · 95%" (muted, `tabular-nums`) below it, or the amount and the percentage on two lines when
  narrow; no box. Each label sits on its slice's side, as near its slice as it can without overlapping
  another (components/dashboard/donut-layout.ts). Hovering a slice or its label pops the slice out slightly.
  The dashboard's Breakdown is the only place they're used.
- **Categorical slice colours** (unit 5.2): the only colour outside the state colours, and only inside charts,
  always with a text label. `--chart-cat-1` to `--chart-cat-5`, taken in ring order (colour belongs
  to the position, not to a category):
  - light: slate `#373d49`, blue `#577fb3`, violet `#5e4c7e`, dusty rose `#916576`, gold-brown `#655114`;
  - dark: `#f4f5f7`, `#77b2fd`, `#9377c3`, `#ed9fbd`, `#d0bf91`.
  Each is at least 3:1 against `--bg-surface` (light 4.1 to 10.9, dark 4.8 to 16.3); any two, "Others"
  included, are at least 12.5 apart (CIEDE2000) for normal vision and under protan, deutan and tritan
  simulation (Machado 2009); none is near an error, warning or success colour.
- Show at most five categories plus "Other", with direct labels where possible.
- Keep gridlines faint and few, and format axis values with `Intl`.
- Don't use a line chart for fewer than four data points; show the figures instead.
- Provide tooltips that also work with keyboard focus, and a data table or short text summary as an
  accessible alternative. A donut is one Tab stop (a `figure` with the summary as its name and a focus ring):
  focus pops the largest slice, the arrow keys move between slices, Escape puts it back, and Tab moves on to
  the labels' links. Screen readers get the summary and the labels. The labels need the chart's width, so
  they appear once the page has loaded in the browser.

## Icons

Lucide React. Stroke-based icons only, and no emoji as icons. Sizes: `h-4 w-4` for inline and sidebar
navigation (in a `size-7` tile), and `h-5 w-5` for buttons. The Google logo is the only non-Lucide icon. Pair
icons with a text label unless the meaning is obvious, and give icon-only buttons an accessible name.

## Pre-Delivery Checklist

- [ ] Colors come from tokens, and pairs meet the contrast targets in both modes.
- [ ] Every interactive element has hover and visible focus states, and works by keyboard.
- [ ] Inputs have visible labels, and errors appear next to the field.
- [ ] Pointer targets are at least 24px, and touch targets on phones at least 44px.
- [ ] Layout works at 375, 768, 1024 and 1440px, with no horizontal page scroll.
- [ ] Reduced-motion is respected, and loading doesn't shift the layout.
