import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { DashboardBreakdown } from "@/components/dashboard/dashboard-breakdown";
import { DashboardSummary } from "@/components/dashboard/dashboard-summary";

export const metadata: Metadata = {
  title: "Dashboard",
};

// The user's financial summary (unit 5.1): Income, Expenses and Savings for a month, a year or All time, and
// the Investments card; then the Breakdown: income and expenses by month (unit 5.3) beside assets by account (unit 5.2),
// income by category beside a place for Goals (Phase 7), and expenses by category (unit 5.2) beside the Budgets (units
// 6.4 and 6.5), a month's in words, a year's or All time's with a chart.
// The search parameters are passed on as a promise and read inside each section's Suspense, so the page shell
// stays static (Cache Components). See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md and
// 5.2-category-and-asset-charts.md and 5.3-spending-and-income-trends.md, and
// context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md and 6.5-monthly-budgets-and-year-chart.md.
export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Dashboard" />
      <DashboardSummary searchParams={searchParams} />
      <DashboardBreakdown searchParams={searchParams} />
    </div>
  );
}
