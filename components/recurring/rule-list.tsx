import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { listRules } from "@/lib/db/recurring-rules";

import { RuleListView } from "./rule-list-view";

// The Recurring page's content (unit 4.1a), read at request time behind Suspense so the page shell stays
// static; the skeleton keeps the toolbar's and three rows' height. The Add dialog's lists (categories, the
// active accounts, the preferred currency for New account) are read in parallel with the rules. See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it shows.
async function Rules() {
  const user = await requireUser();
  const [rules, categories, accounts, { preferredCurrency }] = await Promise.all([
    listRules(user.userId),
    listCategories(user.userId),
    listAccounts(user.userId),
    getProfile(user.userId),
  ]);
  return (
    <RuleListView
      rules={rules}
      lists={{ categories, accounts: accounts.filter((account) => !account.archived), preferredCurrency }}
    />
  );
}

function RuleListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex sm:justify-end">
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-56" />
      </div>
      <div className="divide-y divide-line rounded-xl border border-line bg-surface">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex min-h-14 items-center justify-between gap-4 px-4 py-3 md:px-6">
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="h-3 w-56 max-w-full" />
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RuleList() {
  return (
    <Suspense fallback={<RuleListSkeleton />}>
      <Rules />
    </Suspense>
  );
}
