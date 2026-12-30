import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { budgetsIn, firstBudgetMonth } from "@/lib/budgets/limits-by-month";
import { readBudgetUsages } from "@/lib/budgets/read";
import { budgetTotal } from "@/lib/budgets/total";
import { budgetMonthOf, thisMonth } from "@/lib/budgets/usage";
import { monthBounds, monthOptions, parsePeriod, yearOptions } from "@/lib/dashboard/period";
import { listBudgetPlans } from "@/lib/db/budgets";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { todayInAppZone } from "@/lib/recurring/today";
import type { SearchParamsRecord } from "@/lib/validation/history";

import { BudgetListView } from "./budget-list-view";
import { leftOutText } from "./budget-text";

// The Budgets page's content (unit 6.1), read at request time behind Suspense so the page shell stays static;
// the skeleton keeps the toolbar's, the month line's and three rows' height. The budgets, the categories (for
// the Add dialog: expense ones without a budget this month) and the preferred currency are read in parallel, then the
// month's usage in one grouped sum. Unit 6.5: the month comes from the address, from the first month with a budget to
// this one; a past month is for viewing only. See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md and
// 6.5-monthly-budgets-and-year-chart.md, The Budgets page.
async function Budgets({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const now = new Date();
  const today = todayInAppZone(now);
  const [plans, categories, { preferredCurrency }] = await Promise.all([
    listBudgetPlans(user.userId),
    listCategories(user.userId),
    getProfile(user.userId),
  ]);
  const current = thisMonth(now);
  const firstMonth = firstBudgetMonth(plans);
  // The dashboard's own reading of a month in the address; a year or anything else is this month.
  const first = firstMonth === null ? null : `${firstMonth}-01`;
  const period = parsePeriod(params, today, first);
  const month = budgetMonthOf(period.kind === "month" ? period.month : current, today);
  const budgets = budgetsIn(plans, month.month);
  const usages = await readBudgetUsages(user.userId, budgets, month, preferredCurrency, now);
  const budgeted = new Set(budgets.map((budget) => budget.category.id));
  const free = categories
    .filter((category) => category.type === "expense" && !budgeted.has(category.id))
    .map(({ id, name }) => ({ id, name }));
  const bounds = monthBounds(today, first);
  return (
    <BudgetListView
      items={usages.items}
      total={budgetTotal(usages.items, preferredCurrency)}
      month={month}
      picker={
        bounds.from === bounds.to
          ? null
          : {
              monthOptions: monthOptions(Number(month.month.slice(0, 4)), today, first),
              yearOptions: yearOptions(today, first),
              value: month.month,
              first: bounds.from,
              last: bounds.to,
            }
      }
      anyBudgets={plans.length > 0}
      note={leftOutText(usages.leftOut)}
      freeCategories={free}
      currency={preferredCurrency}
    />
  );
}

function BudgetListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-3 w-44" />
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-32" />
      </div>
      <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4 md:p-6">
        <div className="flex justify-between gap-4">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-5 w-48" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-3 w-56" />
      </div>
      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex min-h-16 flex-col gap-2 px-4 py-3 md:px-6">
            <div className="flex justify-between gap-4">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-40" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function BudgetList({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  return (
    <Suspense fallback={<BudgetListSkeleton />}>
      <Budgets searchParams={searchParams} />
    </Suspense>
  );
}
