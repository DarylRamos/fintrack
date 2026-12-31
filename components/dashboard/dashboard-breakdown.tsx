import { cache, Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import {
  buildAssetBreakdown,
  buildCategoryBreakdown,
  type AssetBreakdown,
  type BreakdownType,
  type CategoryBreakdown,
} from "@/lib/dashboard/breakdown";
import { parsePeriod, periodRange, periodRangeLabel, type DashboardPeriod, type DateSpan } from "@/lib/dashboard/period";
import { listAccounts } from "@/lib/db/accounts";
import { sumByCategory } from "@/lib/db/history";
import { getRateLookup } from "@/lib/fx/index";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";
import { EMPTY_FILTERS, type SearchParamsRecord } from "@/lib/validation/history";

import { BreakdownCard, type BreakdownBody } from "./breakdown-card";
import {
  AS_OF_TODAY,
  ASSETS_TITLE,
  BREAKDOWN_HEADING,
  CATEGORY_TITLES,
  GOALS_SOON,
  GOALS_TITLE,
  leftOutAccountsText,
  leftOutEntriesText,
  NO_ASSETS,
  noCategoryEntriesText,
  owingText,
} from "./breakdown-text";
import { DashboardBudgets } from "./dashboard-budgets";
import { dashboardBasics } from "./dashboard-data";
import { DashboardTrend } from "./dashboard-trend";
import { NOT_AVAILABLE } from "./dashboard-text";

// The dashboard's Breakdown (unit 5.2): Expenses by category and Income by category for the period in the
// address (the same period as the summary), and Assets by account as of today, with the trend
// card (dashboard-trend.tsx) beside Assets, the Budgets card (dashboard-budgets.tsx) beside Expenses and a place for
// Goals beside Income (owner's changes of 2026-12-30). Read at request time behind its
// own Suspense, after the summary: the category sums use the summary's own conditions (sumByCategory), and the
// accounts are the Accounts page's (listAccounts), so no new SQL beyond the one grouped sum. Per-user, never
// cached (invariant 9). See context/feature-specs/phase-5/5.2-category-and-asset-charts.md, Modules.

function categoryBody(breakdown: CategoryBreakdown, currency: CurrencyCode, period: DashboardPeriod, today: string): BreakdownBody {
  switch (breakdown.kind) {
    case "chart":
      return { kind: "bars", type: breakdown.type, slices: breakdown.slices, linkAction: "View transactions." };
    case "empty":
      return { kind: "message", text: noCategoryEntriesText(breakdown.type, period, today) };
    case "unavailable":
      return { kind: "message", text: NOT_AVAILABLE };
  }
}

function assetsBody(breakdown: AssetBreakdown, currency: CurrencyCode): BreakdownBody {
  if (breakdown.kind === "chart" && breakdown.total !== null) {
    return {
      kind: "chart",
      slices: breakdown.slices,
      centreValue: formatMoney(breakdown.total, currency),
      linkAction: "View account.",
    };
  }
  return { kind: "message", text: breakdown.kind === "unavailable" ? NOT_AVAILABLE : NO_ASSETS };
}

function CategoryCard({
  breakdown,
  currency,
  period,
  range,
  today,
}: {
  breakdown: CategoryBreakdown;
  currency: CurrencyCode;
  period: DashboardPeriod;
  range: DateSpan | null;
  today: string;
}) {
  const type: BreakdownType = breakdown.type;
  return (
    <BreakdownCard
      id={`breakdown-${type}`}
      title={CATEGORY_TITLES[type]}
      subtitle={range === null ? null : periodRangeLabel(range)}
      currency={currency}
      body={categoryBody(breakdown, currency, period, today)}
      notes={[breakdown.kind === "empty" ? null : leftOutEntriesText(breakdown.leftOut)]}
    />
  );
}

// The three cards' data, read once per render (React's cache(), keyed by the page's one searchParams promise), so each
// card has its own place in the grid and nothing outlives the request (invariant 9).
const breakdownData = cache(async (searchParams: Promise<SearchParamsRecord>) => {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const { now, today, preferredCurrency, earliest } = await dashboardBasics(user.userId);
  const period = parsePeriod(params, today, earliest);
  const range = periodRange(period, today, earliest);
  const [sums, accounts] = await Promise.all([
    range === null ? Promise.resolve([]) : sumByCategory(user.userId, { ...EMPTY_FILTERS, from: range.from, to: range.to }),
    listAccounts(user.userId),
  ]);
  const lookup = getRateLookup();
  const [expense, income, assets] = await Promise.all([
    buildCategoryBreakdown(lookup, sums, "expense", range, preferredCurrency, now),
    buildCategoryBreakdown(lookup, sums, "income", range, preferredCurrency, now),
    buildAssetBreakdown(lookup, accounts, preferredCurrency, now),
  ]);
  return { expense, income, assets, period, range, today, currency: preferredCurrency };
});

async function Category({ type, searchParams }: { type: BreakdownType; searchParams: Promise<SearchParamsRecord> }) {
  const { currency, period, range, today, ...data } = await breakdownData(searchParams);
  return <CategoryCard breakdown={data[type]} currency={currency} period={period} range={range} today={today} />;
}

async function Assets({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const { assets, currency } = await breakdownData(searchParams);
  return (
    <BreakdownCard
      id="breakdown-assets"
      title={ASSETS_TITLE}
      subtitle={AS_OF_TODAY}
      currency={currency}
      body={assetsBody(assets, currency)}
      notes={[owingText(assets.owing, currency), leftOutAccountsText(assets.leftOut)]}
    />
  );
}

const cardClass = "flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6";

// The place kept for the goals summary (Phase 7), beside Income (owner's request, 2026-12-30).
function GoalsSpace() {
  return (
    <section aria-labelledby="breakdown-goals" className={cardClass}>
      <h3 id="breakdown-goals" className="text-sm font-semibold text-ink">
        {GOALS_TITLE}
      </h3>
      <p className="text-sm text-ink-muted">{GOALS_SOON}</p>
    </section>
  );
}

function SkeletonTitle() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-3 w-24" />
    </div>
  );
}

function CategorySkeleton() {
  return (
    <div className={cardClass} aria-hidden="true">
      <SkeletonTitle />
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}

function AssetsSkeleton() {
  return (
    <div className={cardClass} aria-hidden="true">
      <SkeletonTitle />
      <div className="flex h-60 items-center justify-center">
        <Skeleton className="size-37 rounded-full" />
      </div>
    </div>
  );
}

// Income and expenses by month beside Assets, in halves; then Income beside Goals and Expenses beside Budgets, two parts
// to three, as Goals and Budgets need more room (owner's changes of 2026-12-30). One column below `lg`.
export function DashboardBreakdown({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  return (
    <section aria-labelledby="dashboard-breakdown-heading" className="flex flex-col gap-3">
      <h2 id="dashboard-breakdown-heading" className="text-base font-semibold text-ink">
        {BREAKDOWN_HEADING}
      </h2>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashboardTrend searchParams={searchParams} />
        <Suspense fallback={<AssetsSkeleton />}>
          <Assets searchParams={searchParams} />
        </Suspense>
      </div>
      {/* gap-3 from the column plus 4px: the same 16px as inside the grids. */}
      <div className="mt-1 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Suspense fallback={<CategorySkeleton />}>
          <Category type="income" searchParams={searchParams} />
        </Suspense>
        <GoalsSpace />
        <Suspense fallback={<CategorySkeleton />}>
          <Category type="expense" searchParams={searchParams} />
        </Suspense>
        <DashboardBudgets searchParams={searchParams} />
      </div>
    </section>
  );
}
