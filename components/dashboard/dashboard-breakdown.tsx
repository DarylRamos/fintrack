import { Suspense } from "react";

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
  leftOutAccountsText,
  leftOutEntriesText,
  NO_ASSETS,
  noCategoryEntriesText,
  owingText,
} from "./breakdown-text";
import { dashboardBasics } from "./dashboard-data";
import { NOT_AVAILABLE } from "./dashboard-text";

// The dashboard's Breakdown (unit 5.2): Expenses by category and Income by category for the period in the
// address (the same period as the summary), and Assets by account as of today. Read at request time behind its
// own Suspense, after the summary: the category sums use the summary's own conditions (sumByCategory), and the
// accounts are the Accounts page's (listAccounts), so no new SQL beyond the one grouped sum. Per-user, never
// cached (invariant 9). See context/feature-specs/phase-5/5.2-category-and-asset-charts.md, Modules.

function categoryBody(breakdown: CategoryBreakdown, currency: CurrencyCode, period: DashboardPeriod, today: string): BreakdownBody {
  switch (breakdown.kind) {
    // A list, not a chart (owner's change of 2026-12-21).
    case "chart":
      return { kind: "list", slices: breakdown.slices, linkAction: "View transactions." };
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
  className,
}: {
  className?: string;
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
      className={className}
    />
  );
}

async function Breakdown({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const { now, today, preferredCurrency, earliest } = await dashboardBasics(user.userId);
  const period = parsePeriod(params, today, earliest);
  const range = periodRange(period, today, earliest);
  const [sums, accounts] = await Promise.all([
    range === null ? Promise.resolve([]) : sumByCategory(user.userId, { ...EMPTY_FILTERS, from: range.from, to: range.to }),
    listAccounts(user.userId),
  ]);
  const lookup = getRateLookup();
  const [expenses, income, assets] = await Promise.all([
    buildCategoryBreakdown(lookup, sums, "expense", range, preferredCurrency, now),
    buildCategoryBreakdown(lookup, sums, "income", range, preferredCurrency, now),
    buildAssetBreakdown(lookup, accounts, preferredCurrency, now),
  ]);
  return (
    // The first column: Income over Expenses (by category); Assets takes the other two (one from md).
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      <div className="flex flex-col gap-4">
        <CategoryCard breakdown={income} currency={preferredCurrency} period={period} range={range} today={today} />
        <CategoryCard breakdown={expenses} currency={preferredCurrency} period={period} range={range} today={today} />
      </div>
      <BreakdownCard
        className="lg:col-span-2"
        id="breakdown-assets"
        title={ASSETS_TITLE}
        subtitle={AS_OF_TODAY}
        currency={preferredCurrency}
        body={assetsBody(assets, preferredCurrency)}
        notes={[
          owingText(assets.owing, preferredCurrency),
          leftOutAccountsText(assets.leftOut),
        ]}
      />
    </div>
  );
}

const skeletonCardClass = "flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6";

function SkeletonTitle() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-3 w-24" />
    </div>
  );
}

// The two category lists in the first column and the assets ring beside them, at about their final size.
function BreakdownSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      <div className="flex flex-col gap-4">
        {[0, 1].map((index) => (
          <div key={index} className={skeletonCardClass}>
            <SkeletonTitle />
            <div className="flex flex-col gap-3">
              {[0, 1, 2].map((row) => (
                <Skeleton key={row} className="h-5 w-full" />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={`${skeletonCardClass} lg:col-span-2`}>
        <SkeletonTitle />
        <div className="flex h-60 items-center justify-center">
          <Skeleton className="size-37 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function DashboardBreakdown({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  return (
    <section aria-labelledby="dashboard-breakdown-heading" className="flex flex-col gap-3">
      <h2 id="dashboard-breakdown-heading" className="text-base font-semibold text-ink">
        {BREAKDOWN_HEADING}
      </h2>
      <Suspense fallback={<BreakdownSkeleton />}>
        <Breakdown searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
