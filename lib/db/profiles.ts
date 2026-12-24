import "server-only";

import { DEFAULT_CURRENCY, isSupportedCurrency, type CurrencyCode } from "@/lib/money/currencies";

import { convertBudgetLimits, type LimitRates } from "./budgets";
import { db, type TxClient } from "./client";

// The only code that touches the `profiles` table (unit 1.5). The key is the Supabase auth user's ID,
// so `id` is the owner column: every query filters on it, and `userId` always comes from the verified
// session, never from input (invariant 3). Not cached (invariant 9). See
// context/feature-specs/phase-1/1.5-profile-and-preferred-currency.md, Data Layer.
//
// Unit 6.1 (Question C, Alternative): budget limits are always in the preferred currency, so a save that
// changes it converts every limit in the same database transaction (convertBudgetLimits), and a budget save
// reads the currency under a lock on the same row (lockPreferredCurrency). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Changing the preferred currency.

export interface ProfileView {
  displayName: string | null;
  preferredCurrency: CurrencyCode;
}

// Nothing was saved: the preferred currency changed in another tab since the caller read it ("stale"), the user
// has budgets and there is no usable rate between the two currencies ("no-rate"), or a budget's converted limit
// would be too large to store ("too-large", naming its category).
export type ProfileRefused = { error: "stale" } | { error: "no-rate" } | { error: "too-large"; category: string };

function toCurrency(code: string | null | undefined): CurrencyCode {
  // A code no longer in the list (only if the list shrinks) reads as the default, so the form never
  // shows a value it can't save.
  return code && isSupportedCurrency(code) ? code : DEFAULT_CURRENCY;
}

function toView(row: { displayName: string | null; preferredCurrency: string } | null): ProfileView {
  return { displayName: row?.displayName ?? null, preferredCurrency: toCurrency(row?.preferredCurrency) };
}

const viewFields = { displayName: true, preferredCurrency: true } as const;

// Interactive transactions time out after 5 seconds by default; each round trip from a laptop to the pooler
// takes about 300ms (as the other modules).
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

// The user's profile, or the defaults when they never saved one. Reading never creates a row.
export async function getProfile(userId: string): Promise<ProfileView> {
  const row = await db.profile.findUnique({ where: { id: userId }, select: viewFields });
  return toView(row);
}

// Unit 6.1: the preferred currency, read under a row lock inside the caller's database transaction ("share" for
// a budget save, "update" for a profile save), so a budget is never written in a currency the profile has just
// left. A user with no row yet gets one with the defaults (no name, USD: what reading already returns), so there
// is always a row to lock.
export async function lockPreferredCurrency(tx: TxClient, userId: string, mode: "share" | "update"): Promise<CurrencyCode> {
  await tx.$executeRaw`
    INSERT INTO profiles (id, preferred_currency, updated_at) VALUES (${userId}::uuid, ${DEFAULT_CURRENCY}, now())
    ON CONFLICT (id) DO NOTHING`;
  const rows =
    mode === "update"
      ? await tx.$queryRaw<{ preferred_currency: string }[]>`
          SELECT preferred_currency FROM profiles WHERE id = ${userId}::uuid FOR UPDATE`
      : await tx.$queryRaw<{ preferred_currency: string }[]>`
          SELECT preferred_currency FROM profiles WHERE id = ${userId}::uuid FOR SHARE`;
  return toCurrency(rows[0]?.preferred_currency);
}

// Unit 6.1: what the caller read before saving. `expectedCurrency` is the preferred currency it read (the save
// is refused as "stale" when it has changed since); `rates` converts it into the new one (null when the
// currency doesn't change, or when there is no usable rate).
export interface CurrencyChange {
  expectedCurrency: CurrencyCode;
  rates: LimitRates | null;
}

// Creates the row on the first save, updates it afterwards. Returns what was saved. When the preferred currency
// changes, every budget limit is converted in the same database transaction (unit 6.1); without `change`
// (tests, older callers) the stored currency is taken as expected and there are no rates, so a currency change
// is refused only for a user with budgets.
export async function saveProfile(
  userId: string,
  input: ProfileView,
  change?: CurrencyChange,
): Promise<ProfileView | ProfileRefused> {
  const data = { displayName: input.displayName, preferredCurrency: input.preferredCurrency };
  return db.$transaction(async (tx): Promise<ProfileView | ProfileRefused> => {
    const current = await lockPreferredCurrency(tx, userId, "update");
    if (change && current !== change.expectedCurrency) {
      return { error: "stale" };
    }
    if (input.preferredCurrency !== current) {
      const converted = await convertBudgetLimits(tx, userId, current, input.preferredCurrency, change?.rates ?? null);
      if ("error" in converted) {
        // Nothing has been written yet but the defaults row, which reads the same as no row.
        return converted;
      }
    }
    const row = await tx.profile.update({ where: { id: userId }, data, select: viewFields });
    return toView(row);
  }, TRANSACTION_OPTIONS);
}
