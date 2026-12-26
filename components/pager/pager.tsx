import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { cn } from "@/lib/utils";

// Previous and Next around "Showing 51–100 of 312" (unit 2.6; shared with Notifications since unit 6.2), shown
// when there is more than one page. Plain links, so each page is its own entry in the tab's history (Back
// returns to the previous page of rows) and following one scrolls to the top. A missing end is a disabled
// button, not a link. No hooks, so it is render-tested directly.

const pagerButtonClass = cn(settingsOutlineButtonClass, "min-w-11 px-3 sm:px-3");

export function Pager({
  page,
  pageCount,
  rangeText,
  hrefFor,
}: {
  page: number;
  pageCount: number;
  rangeText: string;
  hrefFor: (page: number) => string;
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
        <Link href={hrefFor(page - 1)} className={pagerButtonClass}>
          {previous}
        </Link>
      ) : (
        <button type="button" disabled className={pagerButtonClass}>
          {previous}
        </button>
      )}
      <p className="text-center text-xs text-ink-muted tabular-nums">{rangeText}</p>
      {page < pageCount ? (
        <Link href={hrefFor(page + 1)} className={pagerButtonClass}>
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
