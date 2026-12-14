import { describe, expect, test } from "vitest";

import {
  DATE_ORDER_MESSAGE,
  EMPTY_FILTERS,
  hasFilters,
  ownFilters,
  parseHistoryParams,
  type SearchParamsRecord,
} from "@/lib/validation/history";
import { latestTransactionDate } from "@/lib/validation/transaction";

// The history's address (unit 2.6): every bad value is ignored, never an error. See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, Validation and the Address.

const ACCOUNT = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const CATEGORY = "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d";
const INCOME_CATEGORY = "0c1e9c55-7a0d-4f7f-b5a5-8f51d6f1e0a2";
const TAG = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";
const OTHER = "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a";

function parse(params: SearchParamsRecord) {
  return parseHistoryParams(params);
}

describe("parseHistoryParams", () => {
  test("no parameters: no filters, page 1", () => {
    expect(parse({})).toEqual({ filters: EMPTY_FILTERS, dates: { from: null, to: null }, page: 1, dateError: null });
  });

  test("keeps every valid parameter", () => {
    const parsed = parse({
      from: "2026-11-01",
      to: "2026-11-30",
      type: "expense",
      account: ACCOUNT,
      category: CATEGORY,
      tag: TAG,
      q: "  coffee  ",
      page: "3",
    });
    expect(parsed.filters).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      type: "expense",
      accountId: ACCOUNT,
      categoryId: CATEGORY,
      tagId: TAG,
      search: "coffee",
    });
    expect(parsed.page).toBe(3);
    expect(parsed.dateError).toBeNull();
  });

  test.each(["2026-02-30", "2026-13-01", "26-11-01", "2026-1-1", "1999-12-31", "", "today"])(
    "ignores the date %j",
    (value) => {
      expect(parse({ from: value }).filters.from).toBeNull();
      expect(parse({ to: value }).filters.to).toBeNull();
    },
  );

  test("accepts dates from 1 Jan 2000 to a year ahead, and 29 Feb in a leap year", () => {
    expect(parse({ from: "2000-01-01" }).filters.from).toBe("2000-01-01");
    expect(parse({ from: "2024-02-29" }).filters.from).toBe("2024-02-29");
    expect(parse({ from: "2025-02-29" }).filters.from).toBeNull();
    expect(parse({ to: latestTransactionDate() }).filters.to).toBe(latestTransactionDate());
    const [year] = latestTransactionDate().split("-").map(Number);
    expect(parse({ to: `${year + 1}-01-01` }).filters.to).toBeNull();
  });

  test("From after To: both dates ignored, the fields keep them, To's message", () => {
    const parsed = parse({ from: "2026-12-01", to: "2026-11-01", type: "income" });
    expect(parsed.filters.from).toBeNull();
    expect(parsed.filters.to).toBeNull();
    expect(parsed.filters.type).toBe("income");
    expect(parsed.dates).toEqual({ from: "2026-12-01", to: "2026-11-01" });
    expect(parsed.dateError).toBe(DATE_ORDER_MESSAGE);
    expect(parse({ from: "2026-11-01", to: "2026-11-01" }).dateError).toBeNull();
  });

  test.each(["Expense", "transfers", "all", ""])("ignores the type %j", (value) => {
    expect(parse({ type: value }).filters.type).toBeNull();
  });

  test("keeps each type", () => {
    for (const type of ["expense", "income", "transfer"] as const) {
      expect(parse({ type }).filters.type).toBe(type);
    }
  });

  test.each(["123", "not-a-uuid", `${ACCOUNT}x`, ""])("ignores the ID %j", (value) => {
    const { filters } = parse({ account: value, category: value, tag: value });
    expect([filters.accountId, filters.categoryId, filters.tagId]).toEqual([null, null, null]);
  });

  test("an ID in capitals is kept in lower case", () => {
    expect(parse({ account: ACCOUNT.toUpperCase() }).filters.accountId).toBe(ACCOUNT);
  });

  test("search: trimmed, at most 100 characters, no control characters", () => {
    expect(parse({ q: "   " }).filters.search).toBeNull();
    expect(parse({ q: "a".repeat(100) }).filters.search).toBe("a".repeat(100));
    expect(parse({ q: "a".repeat(101) }).filters.search).toBeNull();
    expect(parse({ q: "line\nbreak" }).filters.search).toBeNull();
    expect(parse({ q: "tab\there" }).filters.search).toBeNull();
    expect(parse({ q: "50% off_\\" }).filters.search).toBe("50% off_\\");
    expect(parse({ q: "😀".repeat(100) }).filters.search).toBe("😀".repeat(100));
  });

  test.each(["0", "-1", "1.5", "abc", "10001", "", "1e3", " 2"])("page %j is page 1", (value) => {
    expect(parse({ page: value }).page).toBe(1);
  });

  test("page 10,000 is kept", () => {
    expect(parse({ page: "10000" }).page).toBe(10_000);
  });

  test("a repeated parameter uses its first value; unknown ones are ignored", () => {
    const parsed = parse({ type: ["income", "expense"], done: "deleted", page: ["2", "5"] });
    expect(parsed.filters.type).toBe("income");
    expect(parsed.page).toBe(2);
  });

  test("never throws on odd input", () => {
    expect(() => parse({ from: [], q: [], page: undefined })).not.toThrow();
    expect(parse({ from: [] }).filters.from).toBeNull();
  });
});

describe("ownFilters", () => {
  const lists = {
    accountIds: [ACCOUNT],
    categories: [
      { id: CATEGORY, type: "expense" as const },
      { id: INCOME_CATEGORY, type: "income" as const },
    ],
    tagIds: [TAG],
  };
  const all = { ...EMPTY_FILTERS, accountId: ACCOUNT, categoryId: CATEGORY, tagId: TAG };

  test("keeps the user's own IDs", () => {
    expect(ownFilters(all, lists)).toEqual(all);
  });

  test("drops IDs that aren't the user's own (another user's, or a tag deleted since)", () => {
    const foreign = { ...EMPTY_FILTERS, accountId: OTHER, categoryId: OTHER, tagId: OTHER, search: "x" };
    expect(ownFilters(foreign, lists)).toEqual({ ...EMPTY_FILTERS, search: "x" });
  });

  test("drops a category of the other type", () => {
    expect(ownFilters({ ...all, type: "income" }, lists).categoryId).toBeNull();
    expect(ownFilters({ ...all, type: "expense" }, lists).categoryId).toBe(CATEGORY);
    expect(ownFilters({ ...all, type: "income", categoryId: INCOME_CATEGORY }, lists).categoryId).toBe(
      INCOME_CATEGORY,
    );
  });

  test("Transfers clear Category and Tag, and keep the account", () => {
    expect(ownFilters({ ...all, type: "transfer" }, lists)).toEqual({
      ...EMPTY_FILTERS,
      type: "transfer",
      accountId: ACCOUNT,
    });
  });
});

describe("hasFilters", () => {
  test("any value counts", () => {
    expect(hasFilters(EMPTY_FILTERS)).toBe(false);
    expect(hasFilters({ ...EMPTY_FILTERS, to: "2026-11-01" })).toBe(true);
    expect(hasFilters({ ...EMPTY_FILTERS, search: "x" })).toBe(true);
  });
});
