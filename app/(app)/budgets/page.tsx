import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { BudgetList } from "@/components/budgets/budget-list";

export const metadata: Metadata = {
  title: "Budgets",
};

// The user's monthly budgets with their usage and total, this month's or a past month's (`?month=2026-11`, unit 6.5),
// and Add budget (unit 6.1). The list streams in behind
// Suspense. See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.
export default function BudgetsPage({ searchParams }: PageProps<"/budgets">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Budgets" />
      <BudgetList searchParams={searchParams} />
    </div>
  );
}
