import { describe, expect, test } from "vitest";

import { activeFilterCount, historyHref } from "@/lib/history/params";
import { EMPTY_FILTERS, parseHistoryParams } from "@/lib/validation/history";

// The history's address (unit 2.6). See context/feature-specs/phase-2/2.6-transaction-history-filters.md.

const ACCOUNT = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const CATEGORY = "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d";
const TAG = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";

const all = {
  from: "2026-11-01",
  to: "2026-11-30",
  type: "expense" as const,
  accountId: ACCOUNT,
  categoryId: CATEGORY,
  tagId: TAG,
  search: "coffee",
};

describe("historyHref", () => {
  test("no filters on page 1 is plain /transactions", () => {
    expect(historyHref(EMPTY_FILTERS)).toBe("/transactions");
    expect(historyHref(EMPTY_FILTERS, 1)).toBe("/transactions");
  });

  test("a fixed order, page last", () => {
    expect(historyHref(all, 2)).toBe(
      `/transactions?from=2026-11-01&to=2026-11-30&type=expense&account=${ACCOUNT}&category=${CATEGORY}&tag=${TAG}&q=coffee&page=2`,
    );
  });

  test("leaves out empty filters", () => {
    expect(historyHref({ ...EMPTY_FILTERS, accountId: ACCOUNT })).toBe(`/transactions?account=${ACCOUNT}`);
    expect(historyHref(EMPTY_FILTERS, 4)).toBe("/transactions?page=4");
  });

  test.each(["two words", "a&b", "#1", "50%", "café", "日本", "a+b", "x=y"])(
    "encodes the search %j so it reads back the same",
    (search) => {
      const href = historyHref({ ...EMPTY_FILTERS, search });
      expect(href).not.toContain("#");
      const query = new URLSearchParams(href.split("?")[1]);
      expect(query.get("q")).toBe(search);
      expect(parseHistoryParams(Object.fromEntries(query)).filters.search).toBe(search);
    },
  );
});

describe("activeFilterCount", () => {
  test("the date range counts once", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, from: "2026-11-01" })).toBe(1);
    expect(activeFilterCount({ ...EMPTY_FILTERS, from: "2026-11-01", to: "2026-11-30" })).toBe(1);
    expect(activeFilterCount(all)).toBe(6);
  });
});
