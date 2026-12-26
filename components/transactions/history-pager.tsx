import { Pager } from "@/components/pager/pager";
import { historyHref } from "@/lib/history/params";
import type { HistoryFilters } from "@/lib/validation/history";

import { historyRangeText } from "./history-text";

// The history's pages (unit 2.6, Question B): the shared pager, with the filters kept in each page's address. See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, Pages and UI.
export function HistoryPager({
  address,
  page,
  pageCount,
  pageSize,
  shown,
  total,
}: {
  address: HistoryFilters;
  page: number;
  pageCount: number;
  pageSize: number;
  // Rows on this page.
  shown: number;
  total: number;
}) {
  return (
    <Pager
      page={page}
      pageCount={pageCount}
      rangeText={historyRangeText(page, pageSize, shown, total)}
      hrefFor={(target) => historyHref(address, target)}
    />
  );
}
