import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { RuleList } from "@/components/recurring/rule-list";

export const metadata: Metadata = {
  title: "Recurring",
};

// The user's recurring transactions (unit 4.1a), reached from the Transactions page's Recurring button; a
// sub-page of Transactions, so phones show the Back button. The list streams in behind Suspense. See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it shows.
export default function RecurringPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Recurring" parent={{ title: "Transactions", href: "/transactions" }} />
      <RuleList />
    </div>
  );
}
