import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { DashboardBreakdown } from "@/components/dashboard/dashboard-breakdown";
import { DashboardSummary } from "@/components/dashboard/dashboard-summary";

export const metadata: Metadata = {
  title: "Dashboard",
};

// The user's financial summary (unit 5.1): Income, Expenses and Savings for a month, a year or All time, and
// the Investments card; then the Breakdown (unit 5.2): expenses and income by category, assets by account.
// The search parameters are passed on as a promise and read inside each section's Suspense, so the page shell
// stays static (Cache Components). See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md and
// 5.2-category-and-asset-charts.md.
export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Dashboard" />
      <DashboardSummary searchParams={searchParams} />
      <DashboardBreakdown searchParams={searchParams} />
    </div>
  );
}
