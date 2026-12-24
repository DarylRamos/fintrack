import type { Metadata } from "next";

import { BudgetDetails } from "@/components/budgets/budget-details";

// The tab title stays generic: a category's name never goes into it.
export const metadata: Metadata = {
  title: "Budget",
};

// One of the user's budgets (unit 6.1), with View transactions, Edit (a dialog) and Delete. The ID is runtime
// data under Cache Components, so it is read inside the details' Suspense boundary.
export default function BudgetPage({ params }: PageProps<"/budgets/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <BudgetDetails params={params} />
    </div>
  );
}
