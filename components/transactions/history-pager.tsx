import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { historyHref } from "@/lib/history/params";
import { cn } from "@/lib/utils";
import type { HistoryFilters } from "@/lib/validation/history";

import { historyRangeText } from "./history-text";

// The history's pages (unit 2.6, Question B): Previous and Next around "Showing 51–100 of 312", shown when
// there is more than one page. Plain links, so each page is its own entry in the tab's history (Back
// returns to the previous page of rows) and following one scrolls to the top. A missing end is a
// disabled button, not a link. No hooks, so it is render-tested directly. See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, Pages and UI.

const pagerButtonClass = cn(settingsOutlineButtonClass, "min-w-11 px-3 sm:px-3");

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
  if (pageCount <= 1) {
    return null;
  }
  const previous = (
    <>
      <ChevronLeft className="size-4" aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">Previous</span>
    </>
  );
  const next = (
    <>
      <span className="sr-only sm:not-sr-only">Next</span>
      <ChevronRight className="size-4" aria-hidden="true" />
    </>
  );
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={historyHref(address, page - 1)} className={pagerButtonClass}>
          {previous}
        </Link>
      ) : (
        <button type="button" disabled className={pagerButtonClass}>
          {previous}
        </button>
      )}
      <p className="text-center text-xs text-ink-muted tabular-nums">{historyRangeText(page, pageSize, shown, total)}</p>
      {page < pageCount ? (
        <Link href={historyHref(address, page + 1)} className={pagerButtonClass}>
          {next}
        </Link>
      ) : (
        <button type="button" disabled className={pagerButtonClass}>
          {next}
        </button>
      )}
    </nav>
  );
}
