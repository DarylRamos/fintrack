import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { parsePeriod } from "@/lib/dashboard/period";
import { buildTrend, trendWindow } from "@/lib/dashboard/trend";
import { sumHistory } from "@/lib/db/history";
import { getRateLookup } from "@/lib/fx/index";
import { EMPTY_FILTERS, type SearchParamsRecord } from "@/lib/validation/history";

import { dashboardBasics } from "./dashboard-data";
import { TrendCard } from "./trend-card";
import { TRENDS_HEADING } from "./trend-text";

// The dashboard's Trends (unit 5.3): Income and Expenses by month (by year past 24 months for All time), ending
// at the period in the address (the summary's). Read at request time behind its own Suspense, after the
// Breakdown: one sumHistory over the trend's window (the cards' own query, no new SQL), converted by
// lib/dashboard/trend.ts. Per-user, never cached (invariant 9).
// See context/feature-specs/phase-5/5.3-spending-and-income-trends.md, Modules.

async function Trend({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const { now, today, preferredCurrency, earliest } = await dashboardBasics(user.userId);
  const period = parsePeriod(params, today, earliest);
  const window = trendWindow(period, today, earliest);
  const sums = window === null ? [] : await sumHistory(user.userId, { ...EMPTY_FILTERS, from: window.from, to: window.to });
  const trend = await buildTrend(getRateLookup(), sums, window, preferredCurrency, now);
  return <TrendCard trend={trend} />;
}

// The card at its final height: the title and range, the legend, the chart, the disclosure.
function TrendSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6" aria-hidden="true">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="h-50 w-full sm:h-60" />
      <Skeleton className="h-5 w-28" />
    </div>
  );
}

export function DashboardTrend({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  return (
    <section aria-labelledby="dashboard-trends-heading" className="flex flex-col gap-3">
      <h2 id="dashboard-trends-heading" className="text-base font-semibold text-ink">
        {TRENDS_HEADING}
      </h2>
      <Suspense fallback={<TrendSkeleton />}>
        <Trend searchParams={searchParams} />
      </Suspense>
    </section>
  );
}
