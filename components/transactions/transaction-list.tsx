import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { listTagNames } from "@/lib/db/tags";
import { mergeRecent } from "@/lib/activity/recent";
import { listRecentTransactions } from "@/lib/db/transactions";
import { listRecentTransfers } from "@/lib/db/transfers";

import { RECENT_TRANSACTIONS_LIMIT, TransactionListView } from "./transaction-list-view";

// The Transactions page's content (unit 2.2), read at request time behind Suspense so the page shell
// stays static; the skeleton keeps the toolbar's and five rows' height. The Add dialog's lists are read
// in parallel with the transactions (owner's UI change of 2026-11-30); a new transaction never lists an
// archived account (unit 2.4). Unit 2.5: transfers are read in parallel and merged in, each as a sent
// and a received row (lib/activity/recent.ts), until unit 2.6's history query replaces this.
async function RecentTransactions() {
  const user = await requireUser();
  const [transactions, transfers, categories, tagSuggestions, accounts, { preferredCurrency }] = await Promise.all([
    listRecentTransactions(user.userId, RECENT_TRANSACTIONS_LIMIT),
    listRecentTransfers(user.userId, RECENT_TRANSACTIONS_LIMIT),
    listCategories(user.userId),
    listTagNames(user.userId),
    listAccounts(user.userId),
    getProfile(user.userId),
  ]);
  const lists = {
    categories,
    tagSuggestions,
    accounts: accounts.filter((account) => !account.archived),
    preferredCurrency,
  };
  const { rows, hasMore } = mergeRecent(transactions, transfers, RECENT_TRANSACTIONS_LIMIT);
  return <TransactionListView rows={rows} hasMore={hasMore} lists={lists} />;
}

function TransactionListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex sm:justify-end">
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-40" />
      </div>
      <div className="divide-y divide-line rounded-xl border border-line bg-surface">
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className="flex min-h-14 items-center justify-between gap-4 px-4 py-3 md:px-6">
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TransactionList() {
  return (
    <Suspense fallback={<TransactionListSkeleton />}>
      <RecentTransactions />
    </Suspense>
  );
}
