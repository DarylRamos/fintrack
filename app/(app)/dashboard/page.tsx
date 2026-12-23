import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { DashboardBreakdown } from "@/components/dashboard/dashboard-breakdown";
import { DashboardSummary } from "@/components/dashboard/dashboard-summary";
import { DashboardTrend } from "@/components/dashboard/dashboard-trend";

export const metadata: Metadata = {
  title: "Dashboard",
};

// The user's financial summary (unit 5.1): Income, Expenses and Savings for a month, a year or All time, and
// the Investments card; then the Breakdown (unit 5.2): expenses and income by category, assets by account; then
// the Trends (unit 5.3): income and expenses by month.
// The search parameters are passed on as a promise and read inside each section's Suspense, so the page shell
// stays static (Cache Components). See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md and
// 5.2-category-and-asset-charts.md and 5.3-spending-and-income-trends.md.
export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Dashboard" />
      <DashboardSummary searchParams={searchParams} />
      <DashboardBreakdown searchParams={searchParams} />
      <DashboardTrend searchParams={searchParams} />
    </div>
  );
}
