import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { listAccounts, listFilterAccounts } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { HISTORY_PAGE_SIZE, listHistory, sumHistory } from "@/lib/db/history";
import { getProfile } from "@/lib/db/profiles";
import { listTagNames, listTags } from "@/lib/db/tags";
import { convertHistoryTotals } from "@/lib/fx/conversion";
import { getRateLookup } from "@/lib/fx/index";
import { hasFilters, ownFilters, parseHistoryParams, type SearchParamsRecord } from "@/lib/validation/history";

import { TransactionListView } from "./transaction-list-view";

// The Transactions page's content: since unit 2.6 the full history, read at request time behind Suspense
// so the page shell stays static (the address's search parameters are read in here, not in the page). The
// address's filters are parsed (a bad value is ignored), then the IDs are checked against the user's own
// lists, read in parallel with the Add dialog's (owner's UI change of 2026-11-30), so the history query
// only ever sees the user's own IDs; then one page of the history is read (in parallel with the lists
// when the address holds no ID). A new transaction never lists an archived account (unit 2.4). See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, Pages and UI. Unit 3.3: the totals of the
// matching incomes and expenses (every page, not just this one), read with the page and converted into the
// preferred currency at each entry's date's rate.
async function TransactionHistory({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const parsed = parseHistoryParams(params);
  // With no ID in the address (the usual case, and every refresh after Add) there is nothing to check, so
  // the history is read in parallel with the lists: one round trip fewer.
  const hasIds = parsed.filters.accountId !== null || parsed.filters.categoryId !== null || parsed.filters.tagId !== null;
  const [categories, tagSuggestions, accounts, { preferredCurrency }, filterAccounts, tags, unchecked, uncheckedSums] =
    await Promise.all([
      listCategories(user.userId),
      listTagNames(user.userId),
      listAccounts(user.userId),
      getProfile(user.userId),
      listFilterAccounts(user.userId),
      listTags(user.userId),
      hasIds ? null : listHistory(user.userId, parsed.filters, parsed.page),
      hasIds ? null : sumHistory(user.userId, parsed.filters),
    ]);
  const filters = ownFilters(parsed.filters, {
    accountIds: filterAccounts.map((account) => account.id),
    categories,
    tagIds: tags.map((tag) => tag.id),
  });
  const [history, sums] = await Promise.all([
    unchecked ?? listHistory(user.userId, filters, parsed.page),
    uncheckedSums ?? sumHistory(user.userId, filters),
  ]);
  const totals = await convertHistoryTotals(getRateLookup(), sums, preferredCurrency, new Date());
  // The fields show the user's own filters, and From and To as typed (even reversed, with To's message).
  const address = { ...filters, from: parsed.dates.from, to: parsed.dates.to };
  const lists = {
    categories,
    tagSuggestions,
    accounts: accounts.filter((account) => !account.archived),
    preferredCurrency,
  };
  return (
    <TransactionListView
      history={{ ...history, pageSize: HISTORY_PAGE_SIZE }}
      totals={totals}
      address={address}
      filtered={hasFilters(address)}
      filterLists={{ accounts: filterAccounts, categories, tags }}
      lists={lists}
    />
  );
}

// The toolbar, the result line with the Filters button, and five rows.
function TransactionListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-28" />
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-40" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-9 w-24 rounded-lg sm:h-8" />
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

export function TransactionList({ searchParams }: { searchParams: Promise<SearchParamsRecord> }) {
  return (
    <Suspense fallback={<TransactionListSkeleton />}>
      <TransactionHistory searchParams={searchParams} />
    </Suspense>
  );
}
