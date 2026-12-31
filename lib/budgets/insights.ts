import type { BudgetUsageItem, BudgetUsages } from "@/lib/budgets/build";
import { type BudgetMonth, type BudgetUsage, wholePercent } from "@/lib/budgets/usage";
import { lastDayOfMonth } from "@/lib/dashboard/period";
import type { CategorySum } from "@/lib/db/history";
import { convertGroups } from "@/lib/fx/conversion";
import { addDays } from "@/lib/fx/provider";
import type { RateLookup } from "@/lib/fx/rates";
import {
  addExact,
  compareAmounts,
  isPositiveAmount,
  isZeroAmount,
  perDayDown,
  roundExact,
  shareOf,
  subtractAmounts,
} from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";

// What the dashboard's budgets message says (unit 6.4), as data, never sentences: whether to congratulate, which
// budgets are over and what drove them, and which are close. Figures and states are lib/budgets/build.ts's, so
// the message agrees with the Budgets page; the insights come from the same category sums, which are already by
// date, converted with convertGroups. Pure: the sums and the rate lookup come in. See
// context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md.

// How many over-budget details, and how many close-to-limit lines, are shown; the rest are counted.
export const MESSAGE_ROWS = 3;

type AmountUsage = Extract<BudgetUsage, { kind: "amount" }>;

interface AmountItem extends BudgetUsageItem {
  usage: AmountUsage;
}

export interface OverInsights {
  // The first date whose running total passes the limit; `ahead` when it is after today.
  crossed: { date: string; ahead: boolean } | null;
  // The date with the most spending, with its share of the total; null with spending on one date only.
  biggestDay: { date: string; amount: string; percent: string } | null;
  // Against the whole of last month; null when equal, or when either month has entries with no rate.
  lastMonth: { kind: "more"; by: string } | { kind: "less"; amount: string } | { kind: "none" } | null;
}

export interface OverBudget {
  item: AmountItem;
  insights: OverInsights;
}

export interface NearingBudget {
  item: AmountItem;
  // What is left; null at exactly the limit.
  left: string | null;
  // `left` over the month's remaining days, today included, rounded down; null on the last day or when zero.
  perDay: string | null;
}

export type Headline =
  | { kind: "none" }
  | { kind: "over"; names: string[] }
  // Nothing is known to be over, but some spending couldn't be counted, so there is nothing to celebrate yet.
  | { kind: "uncounted" }
  | { kind: "unspent" }
  | { kind: "close"; total: number; close: number; onlyName: string | null }
  // `lastDay`: the month's last day, or a finished month.
  | { kind: "within"; total: number; onlyName: string | null; left: string; lastDay: boolean };

export interface BudgetMessage {
  headline: Headline;
  over: OverBudget[];
  moreOver: number;
  nearing: NearingBudget[];
  moreNearing: number;
  leftOut: number;
}

export function previousMonth(month: BudgetMonth): { month: string; from: string; to: string } {
  const previous = addDays(month.from, -1).slice(0, 7);
  return { month: previous, from: `${previous}-01`, to: lastDayOfMonth(previous) };
}

interface CategorySpending {
  // Oldest first; `exact` is unrounded.
  days: { date: string; exact: string; amount: string }[];
  // Rounded once; null when nothing was converted.
  total: string | null;
  leftOut: number;
}

async function spendingByDay(
  lookup: RateLookup,
  sums: readonly CategorySum[],
  categoryId: string,
  currency: CurrencyCode,
  now: Date,
): Promise<CategorySpending> {
  const converted = await convertGroups(
    lookup,
    sums
      .filter((sum) => sum.type === "expense" && sum.categoryId === categoryId)
      .map((sum) => ({
        key: sum.occurredOn,
        currency: sum.currency,
        occurredOn: sum.occurredOn,
        amount: sum.amount,
        count: sum.count,
      })),
    currency,
    now,
  );
  return {
    days: converted.groups
      .map(({ key, exact, amount }) => ({ date: key, exact, amount }))
      .sort((a, b) => (a.date < b.date ? -1 : 1)),
    total: converted.total,
    leftOut: converted.leftOut,
  };
}

function crossedOn(days: CategorySpending["days"], limit: string, today: string): OverInsights["crossed"] {
  let running = "0";
  for (const day of days) {
    running = addExact([running, day.exact]);
    if (compareAmounts(running, limit) > 0) {
      return { date: day.date, ahead: day.date > today };
    }
  }
  return null;
}

function biggestDayOf(days: CategorySpending["days"]): OverInsights["biggestDay"] {
  if (days.length < 2) {
    return null;
  }
  // The earliest wins a tie.
  const biggest = days.reduce((best, day) => (compareAmounts(day.exact, best.exact) > 0 ? day : best));
  const total = addExact(days.map((day) => day.exact));
  return {
    date: biggest.date,
    amount: biggest.amount,
    percent: wholePercent(biggest.exact, total, shareOf(biggest.exact, total)),
  };
}

function againstLastMonth(
  spent: string,
  thisMonth: CategorySpending,
  lastMonth: CategorySpending,
  currency: CurrencyCode,
): OverInsights["lastMonth"] {
  if (thisMonth.leftOut > 0 || lastMonth.leftOut > 0) {
    return null;
  }
  if (lastMonth.total === null || isZeroAmount(lastMonth.total)) {
    return { kind: "none" };
  }
  const side = compareAmounts(spent, lastMonth.total);
  if (side === 0) {
    return null;
  }
  return side > 0
    ? { kind: "more", by: subtractAmounts(spent, lastMonth.total, currency) }
    : { kind: "less", amount: lastMonth.total };
}

function totalLeft(items: readonly AmountItem[], currency: CurrencyCode): string {
  return roundExact(addExact(items.map((item) => item.usage.remaining.amount)), currency);
}

function nearingBudget(item: AmountItem, month: BudgetMonth, currency: CurrencyCode): NearingBudget {
  const left = item.usage.remaining.amount;
  if (isZeroAmount(left)) {
    return { item, left: null, perDay: null };
  }
  const perDay = month.daysLeft === 0 ? null : perDayDown(left, month.daysLeft + 1, currency);
  return { item, left, perDay: perDay !== null && isPositiveAmount(perDay) ? perDay : null };
}

export async function buildBudgetMessage({
  lookup,
  usages,
  month,
  today,
  currency,
  now,
  sums,
  readLastMonth,
}: {
  lookup: RateLookup;
  usages: BudgetUsages;
  month: BudgetMonth;
  today: string;
  currency: CurrencyCode;
  now: Date;
  // This month's sums, those the usages were built from.
  sums: readonly CategorySum[];
  // Last month's, asked for only when a budget is over.
  readLastMonth: () => Promise<readonly CategorySum[]>;
}): Promise<BudgetMessage> {
  const counted = usages.items.filter((item): item is AmountItem => item.usage.kind === "amount");
  const unavailable = usages.items.length - counted.length;
  const over = counted.filter((item) => item.usage.state === "over");
  const within = counted.filter((item) => item.usage.state !== "over");
  // There is nothing left to watch in a finished month (unit 6.5).
  const nearing = month.finished ? [] : counted.filter((item) => item.usage.state === "nearing");

  let details: OverBudget[] = [];
  let overLeftOut = 0;
  if (over.length > 0) {
    const [lastSums, spending] = await Promise.all([
      readLastMonth(),
      Promise.all(over.map((item) => spendingByDay(lookup, sums, item.budget.category.id, currency, now))),
    ]);
    overLeftOut = spending.reduce((total, entry) => total + entry.leftOut, 0);
    details = await Promise.all(
      over.slice(0, MESSAGE_ROWS).map(async (item, index) => ({
        item,
        insights: {
          crossed: crossedOn(spending[index].days, item.usage.limit, today),
          biggestDay: biggestDayOf(spending[index].days),
          lastMonth: againstLastMonth(
            item.usage.spent,
            spending[index],
            await spendingByDay(lookup, lastSums, item.budget.category.id, currency, now),
            currency,
          ),
        },
      })),
    );
  }

  const total = usages.items.length;
  const onlyName = total === 1 ? usages.items[0].budget.category.name : null;
  const headline = ((): Headline => {
    if (total === 0) {
      return { kind: "none" };
    }
    if (over.length > 0) {
      return { kind: "over", names: over.map((item) => item.budget.category.name) };
    }
    if (usages.leftOut > 0 || unavailable > 0) {
      return { kind: "uncounted" };
    }
    if (counted.every((item) => isZeroAmount(item.usage.spent))) {
      return { kind: "unspent" };
    }
    if (nearing.length > 0) {
      return { kind: "close", total, close: nearing.length, onlyName };
    }
    return { kind: "within", total, onlyName, left: totalLeft(counted, currency), lastDay: month.daysLeft === 0 };
  })();

  return {
    headline,
    over: details,
    moreOver: over.length - details.length,
    nearing: nearing.slice(0, MESSAGE_ROWS).map((item) => nearingBudget(item, month, currency)),
    moreNearing: Math.max(0, nearing.length - MESSAGE_ROWS),
    leftOut: usages.leftOut,
  };
}
