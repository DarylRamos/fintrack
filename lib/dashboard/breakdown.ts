import { OTHER_CATEGORY } from "@/lib/categories/starter";
import type { DateSpan } from "@/lib/dashboard/period";
import type { CategorySum } from "@/lib/db/history";
import { convertAccountBalances, convertGroups } from "@/lib/fx/conversion";
import type { RateLookup } from "@/lib/fx/rates";
import { historyHref } from "@/lib/history/params";
import {
  addExact,
  compareAmounts,
  isPositiveAmount,
  percentText,
  roundExact,
  isZeroAmount,
  shareOf,
} from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";
import { EMPTY_FILTERS } from "@/lib/validation/history";

// The dashboard's breakdowns (unit 5.2): Expenses by category and Income by category for the period, and
// Assets by account as of today, each as at most five named slices plus "Others". Pure: the data comes in
// (the category sums from lib/db/history.ts's sumByCategory, the accounts from listAccounts) and the
// conversion is lib/fx/conversion.ts's; the lookup is passed in, so the tests use a fake. Every amount stays a
// string; a slice's share is an exact decimal string, and chartValue is the only place one becomes a
// `number`, for the chart's geometry (code-standards.md → the drawing exception). See
// context/feature-specs/phase-5/5.2-category-and-asset-charts.md.

// Named slices before "Others".
export const NAMED_SLICES = 5;

export const OTHERS_KEY = "others";
export const OTHERS_NAME = "Others";

// Colour slots: the named slices take 1 to 5 in ring order; "Others" is always grey.
export type SliceColor = 1 | 2 | 3 | 4 | 5 | "others";

export interface BreakdownSlice {
  key: string;
  name: string;
  // Rounded once from the slice's exact sum: a canonical amount in the preferred currency.
  amount: string;
  // The exact share of the total, 0 to 1, 6 decimal places ("0.421875").
  share: string;
  // "42%", "<1%".
  percent: string;
  color: SliceColor;
  // The Transactions page for a category, an account's page; null for "Others".
  href: string | null;
}

// One thing to rank: a category or an account, converted. `others` puts it straight into "Others".
export interface BreakdownItem {
  key: string;
  name: string;
  exact: string;
  href: string | null;
  others?: boolean;
}

function byName(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

// Ranks the items (largest exact value first, ties by name ignoring case), keeps the five largest named ones,
// and puts the rest, with the items marked `others`, into "Others", always last. Items that aren't above zero
// are left out (a pie can't draw them). Shares are of the exact total.
export function buildSlices(items: readonly BreakdownItem[], currency: CurrencyCode): BreakdownSlice[] {
  const positive = items.filter((item) => isPositiveAmount(item.exact));
  const total = addExact(positive.map((item) => item.exact));
  const ranked = positive
    .filter((item) => item.others !== true)
    .sort((a, b) => compareAmounts(b.exact, a.exact) || byName(a.name, b.name));
  const named = ranked.slice(0, NAMED_SLICES);
  const rest = [...ranked.slice(NAMED_SLICES), ...positive.filter((item) => item.others === true)];
  const slice = (key: string, name: string, exact: string, color: SliceColor, href: string | null): BreakdownSlice => {
    const share = shareOf(exact, total);
    return {
      key,
      name,
      amount: roundExact(exact, currency),
      share,
      percent: percentText(share),
      color,
      href,
    };
  };
  const slices = named.map((item, index) => slice(item.key, item.name, item.exact, (index + 1) as SliceColor, item.href));
  if (rest.length > 0) {
    slices.push(slice(OTHERS_KEY, OTHERS_NAME, addExact(rest.map((item) => item.exact)), "others", null));
  }
  return slices;
}

// The chart's geometry for a slice: its exact share as a `number`. The only place an amount's value becomes a
// `number`; it is never shown, summed or stored (R-H).
export function chartValue(share: string): number {
  return Number(share);
}

// Whether a category is the user's own "Other" (O-1: it folds into "Others"). Names are unique per user
// ignoring case, so at most one per type matches.
export function isOtherCategory(name: string | null): boolean {
  return name !== null && name.trim().toLowerCase() === OTHER_CATEGORY.toLowerCase();
}

const NO_CATEGORY_KEY = "none";

export type BreakdownType = "expense" | "income";

// A category chart: the slices, or nothing in the period ("empty"), or every entry left out for want of a
// rate ("unavailable", as the card says "Not available").
export type CategoryBreakdown =
  | {
      kind: "chart";
      type: BreakdownType;
      slices: BreakdownSlice[];
      // The card's own figure: every converted entry summed and rounded once.
      total: string;
      leftOut: number;
    }
  | { kind: "empty"; type: BreakdownType }
  | { kind: "unavailable"; type: BreakdownType; leftOut: number };

export async function buildCategoryBreakdown(
  lookup: RateLookup,
  sums: readonly CategorySum[],
  type: BreakdownType,
  range: DateSpan | null,
  currency: CurrencyCode,
  now: Date,
): Promise<CategoryBreakdown> {
  const ofType = sums.filter((sum) => sum.type === type);
  if (ofType.length === 0) {
    return { kind: "empty", type };
  }
  const names = new Map<string, string | null>();
  for (const sum of ofType) {
    names.set(sum.categoryId ?? NO_CATEGORY_KEY, sum.categoryName);
  }
  const converted = await convertGroups(
    lookup,
    ofType.map((sum) => ({
      key: sum.categoryId ?? NO_CATEGORY_KEY,
      currency: sum.currency,
      occurredOn: sum.occurredOn,
      amount: sum.amount,
      count: sum.count,
    })),
    currency,
    now,
  );
  if (converted.total === null) {
    return { kind: "unavailable", type, leftOut: converted.leftOut };
  }
  const items: BreakdownItem[] = converted.groups.map((group) => {
    const name = names.get(group.key) ?? null;
    const named = group.key !== NO_CATEGORY_KEY && name !== null && !isOtherCategory(name);
    return {
      key: group.key,
      name: named ? name : OTHERS_NAME,
      exact: group.exact,
      href: named
        ? historyHref({ ...EMPTY_FILTERS, from: range?.from ?? null, to: range?.to ?? null, type, categoryId: group.key })
        : null,
      others: !named,
    };
  });
  return { kind: "chart", type, slices: buildSlices(items, currency), total: converted.total, leftOut: converted.leftOut };
}

// An account as the assets chart needs it (lib/db/accounts.ts's AccountView has more).
export interface AssetAccount {
  id: string;
  name: string;
  currency: string;
  balance: string;
  archived: boolean;
}

// The assets chart: active accounts with money in them, at the latest rate. Accounts that owe (a negative
// balance) can't be slices and are counted, with what they owe; accounts with no usable rate are counted.
export interface AssetBreakdown {
  kind: "chart" | "empty" | "unavailable";
  slices: BreakdownSlice[];
  // The slices' total, rounded once; null unless kind is "chart".
  total: string | null;
  owing: { count: number; amount: string } | null;
  leftOut: number;
}

export async function buildAssetBreakdown(
  lookup: RateLookup,
  accounts: readonly AssetAccount[],
  currency: CurrencyCode,
  now: Date,
): Promise<AssetBreakdown> {
  // Archived accounts never count; a zero balance has nothing to draw or owe.
  const active = accounts.filter((account) => !account.archived && !isZeroAmount(account.balance));
  const converted = await convertAccountBalances(lookup, active, currency, now);
  const byId = new Map(active.map((account) => [account.id, account]));
  const positive = converted.accounts.filter((item) => isPositiveAmount(item.exact));
  const negative = converted.accounts.filter((item) => compareAmounts(item.exact, "0") < 0);
  const owing =
    negative.length === 0
      ? null
      : { count: negative.length, amount: roundExact(addExact(negative.map((item) => item.exact)).replace(/^-/, ""), currency) };
  const base = { owing, leftOut: converted.missing.length };
  if (positive.length === 0) {
    // "Not available" only when an account with money in it was left out for want of a rate.
    const missingMoney = converted.missing.some((id) => isPositiveAmount(byId.get(id)?.balance ?? "0"));
    return { kind: missingMoney ? "unavailable" : "empty", slices: [], total: null, ...base };
  }
  const items: BreakdownItem[] = positive.map((item) => ({
    key: item.id,
    name: byId.get(item.id)?.name ?? "",
    exact: item.exact,
    href: `/accounts/${item.id}`,
  }));
  return {
    kind: "chart",
    slices: buildSlices(items, currency),
    total: roundExact(addExact(positive.map((item) => item.exact)), currency),
    ...base,
  };
}
