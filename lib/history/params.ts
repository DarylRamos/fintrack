import type { HistoryFilters } from "@/lib/validation/history";

// The Transactions page's address for a set of history filters and a page (unit 2.6): the parameters in
// a fixed order, empty filters and page 1 left out, so an unfiltered first page is plain /transactions.
// Pure; shared by the page and the filter form. See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, The address.

export const HISTORY_PATH = "/transactions";

export function historyHref(filters: HistoryFilters, page = 1): string {
  const params = new URLSearchParams();
  const entries: [string, string | null][] = [
    ["from", filters.from],
    ["to", filters.to],
    ["type", filters.type],
    ["account", filters.accountId],
    ["category", filters.categoryId],
    ["tag", filters.tagId],
    ["q", filters.search],
  ];
  for (const [name, value] of entries) {
    if (value !== null && value !== "") {
      params.set(name, value);
    }
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const query = params.toString();
  return query === "" ? HISTORY_PATH : `${HISTORY_PATH}?${query}`;
}

// For "Filters · 2": the date range counts once, whichever end is set.
export function activeFilterCount(filters: HistoryFilters): number {
  const dates = filters.from !== null || filters.to !== null ? 1 : 0;
  return (
    dates +
    [filters.type, filters.accountId, filters.categoryId, filters.tagId, filters.search].filter((value) => value !== null)
      .length
  );
}
