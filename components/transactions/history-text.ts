// The history's wording (unit 2.6), shared by the list and its tests. No data access. See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, Counts and empty states.

const countFormat = new Intl.NumberFormat("en-US");

// The result line above the list. A transfer's two rows count as two.
export function historyResultText(total: number, filtered: boolean): string {
  const count = countFormat.format(total);
  if (filtered) {
    return total === 1 ? "1 matches your filters" : `${count} match your filters`;
  }
  return total === 1 ? "1 transaction or transfer" : `${count} transactions and transfers`;
}

// The pager's "Showing 51–100 of 312".
export function historyRangeText(page: number, pageSize: number, shown: number, total: number): string {
  const first = (page - 1) * pageSize + 1;
  const last = first + shown - 1;
  return `Showing ${countFormat.format(first)}–${countFormat.format(last)} of ${countFormat.format(total)}`;
}

export const NO_MATCH_TEXT = "No transactions match these filters.";
