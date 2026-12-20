import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { parsePeriod, periodRange } from "@/lib/dashboard/period";
import { buildSummary } from "@/lib/dashboard/summary";
import { sumHistory } from "@/lib/db/history";
import { getRateLookup } from "@/lib/fx/index";
import { EMPTY_FILTERS, type SearchParamsRecord } from "@/lib/validation/history";

import { dashboardBasics } from "./dashboard-data";
import { DashboardSummaryView } from "./dashboard-summary-view";

// The dashboard's summary (unit 5.1), read at request time behind Suspense so the page shell stays static
// (the address's period is read in here, as the Transactions page reads its filters). The period is checked
// against "today" in the app's time zone and the user's earliest entry (revision 1), which are read first; the
// sums are the history's own (sumHistory with only From and
// To), converted into the preferred currency at each entry's date's rate. Per-user, never cached (invariant
// 9). See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, Modules.
async function Summary({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const { now, today, preferredCurrency, earliest } = await dashboardBasics(user.userId);
  const period = parsePeriod(params, today, earliest);
  const range = periodRange(period, today, earliest);
  const sums = range === null ? [] : await sumHistory(user.userId, { ...EMPTY_FILTERS, from: range.from, to: range.to });
  const summary = await buildSummary(getRateLookup(), sums, preferredCurrency, now);
  return <DashboardSummaryView period={period} range={range} summary={summary} today={today} earliest={earliest} />;
}

// The tabs, the dropdown and the range, four cards and the rate line, at their final heights.
function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-11 w-full rounded-md sm:h-9 sm:w-72" />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Skeleton className="h-11 rounded-md sm:h-8 sm:w-32" />
            <Skeleton className="h-11 rounded-md sm:h-8 sm:w-24" />
          </div>
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="size-8 rounded-lg" />
            </div>
            <Skeleton className="h-8 w-32 max-w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="h-3 w-64 max-w-full" />
    </div>
  );
}

export function DashboardSummary({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  return (
    <Suspense fallback={<SummarySkeleton />}>
      <Summary searchParams={searchParams} />
    </Suspense>
  );
}
