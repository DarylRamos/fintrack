import { datedConversions, isNoRate, latestConversions, rateKey, type RateLookup } from "@/lib/fx/rates";
import { convertAmount, roundExact, sumConverted, sumConvertedExact, type ConversionPart } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";

// The converted figures the pages show (unit 3.3, Questions C to E), built from lib/fx/rates.ts's rules and
// lib/money/convert.ts's arithmetic. Every figure is a signed canonical string in the preferred currency,
// with the rate date beside it; a figure with no usable rate says so instead of guessing. The lookup is
// passed in (lib/fx/index.ts's getRateLookup() in the app, a fake in tests), so this holds no server code.
// Plain values only, so a Server Component can pass them to a client view. See
// context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md, Design.

function earlier(a: string | null, b: string): string {
  return a === null || b < a ? b : a;
}

function later(a: string | null, b: string): string {
  return a === null || b > a ? b : a;
}

// One amount converted: an account's balance at the latest rate, or a transaction at its date's rate.
export type ConvertedFigure =
  | { kind: "same" }
  | { kind: "converted"; amount: string; rateDate: string }
  | { kind: "missing" };

// The total of the active accounts' balances (Question F), each at the latest rate.
export type BalanceTotal =
  | { kind: "total"; amount: string; currency: CurrencyCode; rateDate: string | null }
  | { kind: "missing"; currency: CurrencyCode; missing: string[]; since: string | null };

// One group of the history's sums (lib/db/history.ts's sumHistory): incomes or expenses in one currency on
// one date.
export interface HistorySum {
  type: "income" | "expense";
  currency: string;
  occurredOn: string;
  amount: string;
  count: number;
}

// The history's totals for the filtered rows. `income` and `expenses` are null when no entry of that type
// matched (or none of them had a rate); `rateDates` is null when nothing was converted.
export interface HistoryTotals {
  currency: CurrencyCode;
  income: string | null;
  expenses: string | null;
  rateDates: { first: string; last: string } | null;
  // Entries with no usable rate, left out of both totals (Question C), and how many of them were incomes and
  // expenses (unit 5.1: the dashboard says "Not available" when every entry of a type was left out).
  leftOut: number;
  leftOutIncome: number;
  leftOutExpenses: number;
}

export async function convertLatest(
  lookup: RateLookup,
  amount: string,
  currency: string,
  target: CurrencyCode,
  now: Date,
): Promise<ConvertedFigure> {
  const result = (await latestConversions(lookup, [currency], target, now)).get(currency);
  if (result === undefined || result === "same") {
    return { kind: "same" };
  }
  if (isNoRate(result)) {
    return { kind: "missing" };
  }
  return { kind: "converted", amount: convertAmount(amount, result.fromRate, result.toRate, target), rateDate: result.rateDate };
}

export async function convertOnDate(
  lookup: RateLookup,
  amount: string,
  currency: string,
  date: string,
  target: CurrencyCode,
  now: Date,
): Promise<ConvertedFigure> {
  const result = (await datedConversions(lookup, [{ currency, date }], target, now)).get(rateKey(currency, date));
  if (result === undefined || result === "same") {
    return { kind: "same" };
  }
  if (isNoRate(result)) {
    return { kind: "missing" };
  }
  return { kind: "converted", amount: convertAmount(amount, result.fromRate, result.toRate, target), rateDate: result.rateDate };
}

// The total of these balances (signed canonical amounts) in `target`, or which currencies have no usable
// rate. `since` is the newest stored rate of the first missing currency, when only one is missing.
export async function convertBalances(
  lookup: RateLookup,
  balances: readonly { balance: string; currency: string }[],
  target: CurrencyCode,
  now: Date,
): Promise<BalanceTotal> {
  const conversions = await latestConversions(
    lookup,
    balances.map((item) => item.currency),
    target,
    now,
  );
  const parts: ConversionPart[] = [];
  const missing = new Map<string, string | null>();
  let rateDate: string | null = null;
  for (const item of balances) {
    const result = conversions.get(item.currency);
    if (result === undefined || result === "same") {
      parts.push({ amount: item.balance });
    } else if (isNoRate(result)) {
      missing.set(result.missing, result.lastRateDate);
    } else {
      parts.push({ amount: item.balance, rates: { fromRate: result.fromRate, toRate: result.toRate } });
      rateDate = earlier(rateDate, result.rateDate);
    }
  }
  if (missing.size > 0) {
    const codes = [...missing.keys()].sort();
    return { kind: "missing", currency: target, missing: codes, since: codes.length === 1 ? (missing.get(codes[0]) ?? null) : null };
  }
  return { kind: "total", amount: sumConverted(parts, target), currency: target, rateDate };
}

// The history's income and expense totals in `target`, each group at its own date's rate. Null when there
// is no income or expense to total.
export async function convertHistoryTotals(
  lookup: RateLookup,
  sums: readonly HistorySum[],
  target: CurrencyCode,
  now: Date,
): Promise<HistoryTotals | null> {
  if (sums.length === 0) {
    return null;
  }
  const conversions = await datedConversions(
    lookup,
    sums.map((sum) => ({ currency: sum.currency, date: sum.occurredOn })),
    target,
    now,
  );
  const income: ConversionPart[] = [];
  const expenses: ConversionPart[] = [];
  let leftOutIncome = 0;
  let leftOutExpenses = 0;
  let first: string | null = null;
  let last: string | null = null;
  for (const sum of sums) {
    const result = conversions.get(rateKey(sum.currency, sum.occurredOn));
    const list = sum.type === "income" ? income : expenses;
    if (result === undefined || result === "same") {
      list.push({ amount: sum.amount });
    } else if (isNoRate(result)) {
      if (sum.type === "income") {
        leftOutIncome += sum.count;
      } else {
        leftOutExpenses += sum.count;
      }
    } else {
      list.push({ amount: sum.amount, rates: { fromRate: result.fromRate, toRate: result.toRate } });
      first = earlier(first, result.rateDate);
      last = later(last, result.rateDate);
    }
  }
  return {
    currency: target,
    income: income.length > 0 ? sumConverted(income, target) : null,
    expenses: expenses.length > 0 ? sumConverted(expenses, target) : null,
    rateDates: first !== null && last !== null ? { first, last } : null,
    leftOut: leftOutIncome + leftOutExpenses,
    leftOutIncome,
    leftOutExpenses,
  };
}

// Unit 5.2 (the dashboard's charts). One part of a breakdown: incomes or expenses of one group (a category)
// in one currency on one date, as lib/db/history.ts's sumByCategory gives them.
export interface GroupSum {
  key: string;
  currency: string;
  occurredOn: string;
  amount: string;
  count: number;
}

// A group converted: its exact, unrounded value (for ranking and shares) and its amount, rounded once.
export interface ConvertedGroup {
  key: string;
  exact: string;
  amount: string;
}

export interface ConvertedGroups {
  // The groups with anything converted, in the order first seen.
  groups: ConvertedGroup[];
  // Every converted part summed at full precision and rounded once, as convertHistoryTotals rounds its
  // totals, so a chart's total is the card's figure. Null when nothing was converted.
  total: string | null;
  // Entries with no usable rate, left out.
  leftOut: number;
  // The same count by group key (unit 6.5), for the keys with any.
  leftOutBy: Record<string, number>;
  rateDates: { first: string; last: string } | null;
}

// Each group's sums in `target`, every part at its own date's rate (as convertHistoryTotals does), one
// rounding per group at the end.
export async function convertGroups(
  lookup: RateLookup,
  sums: readonly GroupSum[],
  target: CurrencyCode,
  now: Date,
): Promise<ConvertedGroups> {
  const conversions = await datedConversions(
    lookup,
    sums.map((sum) => ({ currency: sum.currency, date: sum.occurredOn })),
    target,
    now,
  );
  const parts = new Map<string, ConversionPart[]>();
  const all: ConversionPart[] = [];
  const leftOutBy: Record<string, number> = {};
  let leftOut = 0;
  let first: string | null = null;
  let last: string | null = null;
  for (const sum of sums) {
    const result = conversions.get(rateKey(sum.currency, sum.occurredOn));
    let part: ConversionPart;
    if (result === undefined || result === "same") {
      part = { amount: sum.amount };
    } else if (isNoRate(result)) {
      leftOut += sum.count;
      leftOutBy[sum.key] = (leftOutBy[sum.key] ?? 0) + sum.count;
      continue;
    } else {
      part = { amount: sum.amount, rates: { fromRate: result.fromRate, toRate: result.toRate } };
      first = earlier(first, result.rateDate);
      last = later(last, result.rateDate);
    }
    const list = parts.get(sum.key) ?? [];
    list.push(part);
    parts.set(sum.key, list);
    all.push(part);
  }
  return {
    groups: [...parts].map(([key, list]) => {
      const exact = sumConvertedExact(list);
      return { key, exact, amount: roundExact(exact, target) };
    }),
    total: all.length > 0 ? sumConverted(all, target) : null,
    leftOut,
    leftOutBy,
    rateDates: first !== null && last !== null ? { first, last } : null,
  };
}

// One account's balance in `target` at the latest rate: exact and rounded once.
export interface ConvertedBalance {
  id: string;
  exact: string;
  amount: string;
}

export interface ConvertedBalances {
  accounts: ConvertedBalance[];
  // The accounts whose currency has no usable rate, left out.
  missing: string[];
  // The oldest latest rate used, or null when nothing was converted (every account in `target`).
  rateDate: string | null;
}

// Each account's balance in `target` at the latest rate, as the Accounts page converts them.
export async function convertAccountBalances(
  lookup: RateLookup,
  accounts: readonly { id: string; balance: string; currency: string }[],
  target: CurrencyCode,
  now: Date,
): Promise<ConvertedBalances> {
  const conversions = await latestConversions(
    lookup,
    accounts.map((account) => account.currency),
    target,
    now,
  );
  const converted: ConvertedBalance[] = [];
  const missing: string[] = [];
  let rateDate: string | null = null;
  for (const account of accounts) {
    const result = conversions.get(account.currency);
    let part: ConversionPart;
    if (result === undefined || result === "same") {
      part = { amount: account.balance };
    } else if (isNoRate(result)) {
      missing.push(account.id);
      continue;
    } else {
      part = { amount: account.balance, rates: { fromRate: result.fromRate, toRate: result.toRate } };
      rateDate = earlier(rateDate, result.rateDate);
    }
    const exact = sumConvertedExact([part]);
    converted.push({ id: account.id, exact, amount: roundExact(exact, target) });
  }
  return { accounts: converted, missing, rateDate };
}
