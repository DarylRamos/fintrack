import "server-only";

import { type ConvertedLimit, convertLimit } from "@/lib/budgets/limits";
import { currencyDecimals, DEFAULT_CURRENCY, isSupportedCurrency, type CurrencyCode } from "@/lib/money/currencies";
import type { NotificationPreferencesValues } from "@/lib/validation/notification-preferences";

import { convertBudgetLimits, type LimitRates } from "./budgets";
import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";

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
// has budgets or a large-transaction amount (unit 6.3; `needs` says when that amount is what needs it) and there is
// no usable rate between the two currencies ("no-rate"), or a converted figure would be too large to store
// ("too-large", naming the budget's category, or null for the large-transaction amount).
export type ProfileRefused =
  | { error: "stale" }
  | { error: "no-rate"; needs?: "amount" | "both" }
  | { error: "too-large"; category: string | null };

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

// The large-transaction amount in the new currency (the budget limits' own rule), or null when none is set.
async function convertedAmount(
  tx: TxClient,
  userId: string,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: LimitRates | null,
): Promise<ConvertedLimit | "no-rate" | null> {
  const row = await tx.profile.findUnique({ where: { id: userId }, select: { significantAmount: true } });
  const amount = row?.significantAmount ?? null;
  if (amount === null) {
    return null;
  }
  return rates === null
    ? "no-rate"
    : convertLimit(amount.toFixed(currencyDecimals(from)), rates.fromRate, rates.toRate, to);
}

// Creates the row on the first save, updates it afterwards. Returns what was saved. When the preferred currency
// changes, every budget limit (unit 6.1) and the large-transaction amount (unit 6.3) are converted in the same
// database transaction; without `change` (tests, older callers) the stored currency is taken as expected and there
// are no rates, so a currency change is refused only for a user with either.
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
    let significantAmount: string | undefined;
    if (input.preferredCurrency !== current) {
      const rates = change?.rates ?? null;
      // The amount is worked out before the limits are written, so a refusal has written nothing but the defaults
      // row, which reads the same as no row.
      const amount = await convertedAmount(tx, userId, current, input.preferredCurrency, rates);
      if (amount !== null && amount !== "no-rate" && !amount.ok) {
        return { error: "too-large", category: null };
      }
      const limits = await convertBudgetLimits(tx, userId, current, input.preferredCurrency, rates);
      if ("error" in limits) {
        return limits.error === "no-rate" && amount === "no-rate" ? { error: "no-rate", needs: "both" } : limits;
      }
      if (amount === "no-rate") {
        return { error: "no-rate", needs: "amount" };
      }
      significantAmount = amount?.amount;
    }
    const row = await tx.profile.update({ where: { id: userId }, data: { ...data, significantAmount }, select: viewFields });
    return toView(row);
  }, TRANSACTION_OPTIONS);
}

// Unit 6.3: which alerts the user gets. The amount is always in the preferred currency.
export interface NotificationPreferences {
  currency: CurrencyCode;
  budgetAlerts: boolean;
  significantAlerts: boolean;
  // Canonical (unit 2.1), kept while the alerts are off; null when never set.
  significantAmount: string | null;
}

const preferenceFields = {
  preferredCurrency: true,
  budgetAlerts: true,
  significantAlerts: true,
  significantAmount: true,
} as const satisfies Prisma.ProfileSelect;

function toPreferences(row: Prisma.ProfileGetPayload<{ select: typeof preferenceFields }> | null): NotificationPreferences {
  const currency = toCurrency(row?.preferredCurrency);
  return {
    currency,
    // The columns' defaults, for a user with no row yet.
    budgetAlerts: row?.budgetAlerts ?? true,
    significantAlerts: row?.significantAlerts ?? false,
    significantAmount: row?.significantAmount?.toFixed(currencyDecimals(currency)) ?? null,
  };
}

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  return toPreferences(await db.profile.findUnique({ where: { id: userId }, select: preferenceFields }));
}

// Saves them, under the lock a currency change takes: refused ("currency") when the amount was entered in a currency
// that is no longer the preferred one. With the large-transaction alerts off, the stored amount stays as it was.
export async function saveNotificationPreferences(
  userId: string,
  values: NotificationPreferencesValues,
): Promise<NotificationPreferences | { error: "currency" }> {
  return db.$transaction(async (tx): Promise<NotificationPreferences | { error: "currency" }> => {
    if ((await lockPreferredCurrency(tx, userId, "update")) !== values.currency) {
      return { error: "currency" };
    }
    const { budgetAlerts, significantAlerts } = values;
    const significantAmount = significantAlerts ? values.amount : undefined;
    return toPreferences(
      await tx.profile.update({
        where: { id: userId },
        data: { budgetAlerts, significantAlerts, significantAmount },
        select: preferenceFields,
      }),
    );
  }, TRANSACTION_OPTIONS);
}
