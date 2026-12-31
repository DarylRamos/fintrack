import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { budgetsIn, firstBudgetMonth, monthsBetween } from "@/lib/budgets/limits-by-month";
import { readBudgetMonth, readBudgetPeriod } from "@/lib/budgets/read";
import { budgetMonthOf } from "@/lib/budgets/usage";
import { periodChart } from "@/lib/budgets/year";
import { parsePeriod } from "@/lib/dashboard/period";
import { listBudgetPlans } from "@/lib/db/budgets";
import type { SearchParamsRecord } from "@/lib/validation/history";

import { BudgetsCard } from "./budgets-card";
import { BudgetsYearCard } from "./budgets-year-card";
import { dashboardBasics } from "./dashboard-data";

// The dashboard's Budgets card (units 6.4 and 6.5), in the Breakdown beside Expenses, for the period in the address: a month's budgets in
// words; or a year's (or All time's) months within and over budget, with a chart. Read at request time behind its own
// Suspense; the period, "today" and the preferred currency are the other sections'. Per-user, never cached (invariant
// 9). See context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md and
// 6.5-monthly-budgets-and-year-chart.md.

async function Budgets({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const [{ now, today, preferredCurrency, earliest }, plans] = await Promise.all([
    dashboardBasics(user.userId),
    listBudgetPlans(user.userId),
  ]);
  const period = parsePeriod(params, today, earliest);
  if (period.kind === "month") {
    const month = budgetMonthOf(period.month, today);
    const overview = await readBudgetMonth(
      user.userId,
      budgetsIn(plans, month.month),
      month,
      preferredCurrency,
      now,
      today,
    );
    return <BudgetsCard {...overview} month={month} anyBudgets={plans.length > 0} currency={preferredCurrency} />;
  }
  const current = today.slice(0, 7);
  const first = firstBudgetMonth(plans) ?? current;
  const year = period.kind === "year" ? String(period.year).padStart(4, "0") : null;
  // A year's twelve months, or every year since the first budget.
  const keys =
    year === null
      ? [...new Set(monthsBetween(first, current).map((month) => month.slice(0, 4)))]
      : monthsBetween(`${year}-01`, `${year}-12`);
  const months = year === null ? monthsBetween(first, current) : keys.filter((month) => month <= current);
  const result = await readBudgetPeriod(user.userId, plans, months, current, preferredCurrency, now);
  return (
    <BudgetsYearCard
      period={result}
      chart={periodChart(result, keys, current, preferredCurrency)}
      year={year}
      currency={preferredCurrency}
    />
  );
}

// The congratulation's size, the shortest common state.
function BudgetsSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6" aria-hidden="true">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-3 w-40" />
      </div>
      <Skeleton className="h-4 w-64 max-w-full" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-3 w-40" />
      </div>
    </div>
  );
}

export function DashboardBudgets({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  return (
    <Suspense fallback={<BudgetsSkeleton />}>
      <Budgets searchParams={searchParams} />
    </Suspense>
  );
}
