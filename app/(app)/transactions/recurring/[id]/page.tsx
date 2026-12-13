import type { Metadata } from "next";

import { RuleDetails } from "@/components/recurring/rule-details";

// The tab title stays generic: a rule's description never goes into it.
export const metadata: Metadata = {
  title: "Recurring transaction",
};

// One of the user's recurring rules (unit 4.1a), with Edit (a dialog), Pause or Resume, and Delete. The ID
// is runtime data under Cache Components, so it is read inside the details' Suspense boundary.
export default function RecurringRulePage({ params }: PageProps<"/transactions/recurring/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <RuleDetails params={params} />
    </div>
  );
}
