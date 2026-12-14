"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useRef, useState, useTransition } from "react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { CategoryView } from "@/lib/categories/starter";
import type { FilterAccount } from "@/lib/db/accounts";
import { activeFilterCount, HISTORY_PATH, historyHref } from "@/lib/history/params";
import { cn } from "@/lib/utils";
import { EMPTY_FILTERS, type HistoryFilters as Filters, searchParam } from "@/lib/validation/history";

import { type FilterDraft, HistoryFilterForm, toDraft, toFilters } from "./history-filter-form";

// The history's filters (unit 2.6): the toolbar, the result line with the Filters button on its right,
// the sheet the button opens (from the right, at every width; owner's UI change of 2026-12-02, replacing
// the panel above the list), and the list itself (children), which dims while a change loads. A change
// applies at once (Question H): a select or a complete date when it changes, Search on Enter, when it
// loses focus or when the sheet closes. It replaces the address (Back leaves the page, not the last
// filter) inside a transition, and the page re-renders on the server with the new filters. The sheet
// closes on Back like every dialog, keeping the address it changed (`keepAddress`). The fields follow the
// address on every change of it, so a kept page or Back never leaves a field out of step with the rows.
// See context/feature-specs/phase-2/2.6-transaction-history-filters.md, Pages and UI.

// A small button (owner's UI change of 2026-12-02): 36px on phones, with the touch area kept at 44px by
// the `after` box, and 32px from `sm`.
const filtersButtonClass = cn(
  settingsOutlineButtonClass,
  "relative h-9 shrink-0 gap-1.5 px-3 text-xs whitespace-nowrap after:absolute after:-inset-1 sm:h-8 sm:px-3 sm:after:hidden",
);

// Slides the sheet its whole width, like a sidebar (shadcn's default moves it 40px and fades), and leaves
// faster than it enters. On a short screen (a phone on its side, or a high zoom) the whole sheet scrolls
// under its title, so the fixed footer doesn't squeeze the fields.
const sheetClass =
  "gap-0 outline-none duration-250 ease-out data-closed:duration-150 data-closed:ease-in data-[side=right]:w-[calc(100%-48px)] data-open:[--tw-enter-opacity:1]! data-open:[--tw-enter-translate-x:100%]! data-closed:[--tw-exit-opacity:1]! data-closed:[--tw-exit-translate-x:100%]! [@media(max-height:30rem)]:scroll-pt-16 [@media(max-height:30rem)]:overflow-y-auto";

export function HistoryFilters({
  address,
  accounts,
  categories,
  tags,
  resultText,
  filtered,
  toolbar,
  children,
}: {
  // The filters the address holds (the user's own IDs only; From and To as typed, even reversed).
  address: Filters;
  accounts: readonly FilterAccount[];
  categories: readonly CategoryView[];
  tags: readonly { id: string; name: string }[];
  resultText: string;
  // Any filter is set, so Clear filters shows.
  filtered: boolean;
  // Add transaction.
  toolbar: ReactNode;
  // The card of rows and the pager.
  children: ReactNode;
}) {
  const router = useRouter();
  // Re-renders as soon as the address changes, which can be before the new rows arrive, so the hook below
  // keeps the latest address.
  useSearchParams();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const filtersRef = useRef<HTMLButtonElement>(null);

  // The fields follow the address: when it changes (a filter applied, Back, a kept page shown again),
  // the draft is set from it during render, which keeps focus where it is.
  const href = historyHref(address);
  const [draft, setDraft] = useState(() => toDraft(address));
  const [shownHref, setShownHref] = useState(href);
  // Custom range chosen in the Date select before any date changes.
  const [customChosen, setCustomChosen] = useState(false);
  if (shownHref !== href) {
    setShownHref(href);
    setDraft(toDraft(address));
    setCustomChosen(false);
  }

  function apply(next: FilterDraft) {
    setDraft(next);
    startTransition(() => {
      router.replace(historyHref(toFilters(next)), { scroll: false });
    });
  }

  function applySearch() {
    if (searchParam(draft.search) !== address.search) {
      apply(draft);
    }
  }

  function clear() {
    setDraft(toDraft(EMPTY_FILTERS));
    setCustomChosen(false);
    startTransition(() => {
      router.replace(HISTORY_PATH, { scroll: false });
    });
  }

  function changeOpen(next: boolean) {
    if (!next) {
      // Escape and Back close the sheet with Search still focused.
      applySearch();
    }
    setOpen(next);
  }

  useCloseOnBack(open, () => changeOpen(false), { keepAddress: true });

  const count = activeFilterCount(address);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">{toolbar}</div>
      <div className="flex min-h-9 items-center justify-between gap-3 sm:min-h-8">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3">
          {/* Only the open sheet's own line announces: a live region isn't hidden with the rest of the page. */}
          <p className="text-xs text-ink-muted" aria-live={open ? undefined : "polite"}>
            {resultText}
          </p>
          {filtered ? (
            <button
              type="button"
              onClick={() => {
                clear();
                // This button goes away with the filters.
                filtersRef.current?.focus();
              }}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-sm text-xs font-medium text-ink underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none sm:min-h-6"
            >
              Clear filters
            </button>
          ) : null}
        </div>
        <Sheet open={open} onOpenChange={changeOpen}>
          <SheetTrigger asChild>
            <button ref={filtersRef} type="button" className={filtersButtonClass}>
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              {count > 0 ? `Filters · ${count}` : "Filters"}
              {count > 0 ? <span className="sr-only"> active</span> : null}
            </button>
          </SheetTrigger>
          <SheetContent
            side="right"
            className={sheetClass}
            showCloseButton={false}
            // Focus starts on the sheet, not on Search, which would open a phone's keyboard over it.
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              (event.currentTarget as HTMLElement).focus();
            }}
          >
            <SheetHeader className="sticky top-0 z-10 min-h-14 justify-center border-b border-line bg-popover py-2 pr-16">
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription className="sr-only">
                Choose which transactions and transfers show. Changes apply at once.
              </SheetDescription>
              <SheetClose className="absolute top-1/2 right-1.5 inline-flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-ink-muted transition-colors duration-200 hover:bg-fill hover:text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none motion-reduce:transition-none sm:right-3 sm:size-8">
                <X className="size-4" aria-hidden="true" />
                <span className="sr-only">Close</span>
              </SheetClose>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 [@media(max-height:30rem)]:flex-none [@media(max-height:30rem)]:overflow-visible">
              <HistoryFilterForm
                draft={draft}
                customChosen={customChosen}
                accounts={accounts}
                categories={categories}
                tags={tags}
                onDraft={setDraft}
                onApply={apply}
                onCustomChosen={setCustomChosen}
                onSearchBlur={applySearch}
              />
            </div>
            <SheetFooter className="gap-3 border-t border-line pb-[max(1rem,env(safe-area-inset-bottom))]">
              <p
                className={cn(
                  "text-xs text-ink-muted transition-opacity duration-200 motion-reduce:transition-none",
                  pending && "opacity-60",
                )}
                aria-live="polite"
                aria-busy={pending}
              >
                {resultText}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={clear} className={cn(settingsOutlineButtonClass, "px-2")}>
                  Clear filters
                </button>
                <button type="button" onClick={() => changeOpen(false)} className={cn(settingsPrimaryButtonClass, "px-2")}>
                  Show results
                </button>
              </div>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </div>
      <div
        aria-busy={pending}
        className={cn(
          "flex flex-col gap-4 transition-opacity duration-200 motion-reduce:transition-none",
          pending && "opacity-60",
        )}
      >
        {children}
      </div>
    </div>
  );
}
