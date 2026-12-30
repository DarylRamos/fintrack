import { describe, expect, test } from "vitest";

import {
  convertAccountBalances,
  convertBalances,
  convertGroups,
  convertHistoryTotals,
  convertLatest,
  convertOnDate,
} from "@/lib/fx/conversion";

import { fakeLookup, NOW, TABLE } from "./fx-rate-lookup-fake";

// Unit 3.3: the figures the pages show. See context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md,
// Design.

const lookup = () => fakeLookup(TABLE);

describe("convertLatest and convertOnDate", () => {
  test("an account's balance at the latest rate", async () => {
    // -100 USD Ã— 1.43 Ã· 1.08 = -132.407â€¦
    expect(await convertLatest(lookup(), "-100.00", "USD", "SGD", NOW)).toEqual({
      kind: "converted",
      amount: "-132.41",
      rateDate: "2026-12-09",
    });
  });

  test("a transaction at its own date's rate", async () => {
    // 45 USD Ã— 1.40 Ã· 1.05 = 60
    expect(await convertOnDate(lookup(), "45.00", "USD", "2026-12-05", "SGD", NOW)).toEqual({
      kind: "converted",
      amount: "60.00",
      rateDate: "2026-12-04",
    });
  });

  test("the same currency, and no rate", async () => {
    expect(await convertLatest(lookup(), "1.00", "SGD", "SGD", NOW)).toEqual({ kind: "same" });
    expect(await convertOnDate(lookup(), "1.00", "USD", "2024-06-01", "SGD", NOW)).toEqual({ kind: "missing" });
    expect(await convertLatest(lookup(), "1.00", "PHP", "SGD", NOW)).toEqual({ kind: "missing" });
  });
});

describe("convertBalances", () => {
  test("adds the balances exactly and rounds once, with the earliest rate date", async () => {
    // 100 SGD + 50 USD Ã— 1.43 Ã· 1.08 (66.203â€¦) âˆ’ 10 EUR Ã— 1.43 = 152.20â€¦
    const total = await convertBalances(
      lookup(),
      [
        { balance: "100.00", currency: "SGD" },
        { balance: "50.00", currency: "USD" },
        { balance: "-10.00", currency: "EUR" },
      ],
      "SGD",
      NOW,
    );
    expect(total).toEqual({ kind: "total", amount: "151.90", currency: "SGD", rateDate: "2026-12-09" });
  });

  test("all in the preferred currency: no rate date", async () => {
    const total = await convertBalances(
      lookup(),
      [
        { balance: "100.00", currency: "SGD" },
        { balance: "-0.50", currency: "SGD" },
      ],
      "SGD",
      NOW,
    );
    expect(total).toEqual({ kind: "total", amount: "99.50", currency: "SGD", rateDate: null });
  });

  test("a currency with no recent rate: no total, the currency and its last rate date", async () => {
    const total = await convertBalances(
      lookup(),
      [
        { balance: "100.00", currency: "SGD" },
        { balance: "500.00", currency: "PHP" },
      ],
      "SGD",
      NOW,
    );
    expect(total).toEqual({ kind: "missing", currency: "SGD", missing: ["PHP"], since: "2026-11-20" });
  });

  test("several currencies with no rate: each named, no date", async () => {
    const total = await convertBalances(
      lookup(),
      [
        { balance: "1.00", currency: "PHP" },
        { balance: "1.00", currency: "CHF" },
      ],
      "SGD",
      NOW,
    );
    expect(total).toEqual({ kind: "missing", currency: "SGD", missing: ["CHF", "PHP"], since: null });
  });

  test("no balances is zero", async () => {
    expect(await convertBalances(lookup(), [], "JPY", NOW)).toEqual({
      kind: "total",
      amount: "0",
      currency: "JPY",
      rateDate: null,
    });
  });
});

describe("convertHistoryTotals", () => {
  test("nothing to total is null", async () => {
    expect(await convertHistoryTotals(lookup(), [], "SGD", NOW)).toBeNull();
  });

  test("each group at its own date's rate; entries with no rate left out and counted", async () => {
    const totals = await convertHistoryTotals(
      lookup(),
      [
        { type: "income", currency: "SGD", occurredOn: "2026-12-01", amount: "2500.0000", count: 1 },
        // 30 USD on 4 Dec: Ã— 1.40 Ã· 1.05 = 40
        { type: "expense", currency: "USD", occurredOn: "2026-12-04", amount: "30.0000", count: 2 },
        // 10.80 USD on 9 Dec: Ã— 1.43 Ã· 1.08 = 14.30
        { type: "expense", currency: "USD", occurredOn: "2026-12-09", amount: "10.8000", count: 1 },
        { type: "expense", currency: "SGD", occurredOn: "2023-01-01", amount: "5.0000", count: 1 },
        // Before the first rate: left out.
        { type: "expense", currency: "USD", occurredOn: "2024-06-01", amount: "99.0000", count: 3 },
      ],
      "SGD",
      NOW,
    );
    expect(totals).toEqual({
      currency: "SGD",
      income: "2500.00",
      expenses: "59.30",
      rateDates: { first: "2026-12-04", last: "2026-12-09" },
      leftOut: 3,
      leftOutIncome: 0,
      leftOutExpenses: 3,
    });
  });

  test("only one type matched: the other is null; nothing converted: no rate dates", async () => {
    const totals = await convertHistoryTotals(
      lookup(),
      [{ type: "expense", currency: "SGD", occurredOn: "2026-12-01", amount: "12.3400", count: 2 }],
      "SGD",
      NOW,
    );
    expect(totals).toEqual({ currency: "SGD", income: null, expenses: "12.34", rateDates: null, leftOut: 0, leftOutIncome: 0, leftOutExpenses: 0 });
  });

  test("every entry without a rate: no totals, only the count", async () => {
    const totals = await convertHistoryTotals(
      lookup(),
      [{ type: "income", currency: "USD", occurredOn: "2020-01-01", amount: "1.0000", count: 4 }],
      "SGD",
      NOW,
    );
    expect(totals).toEqual({ currency: "SGD", income: null, expenses: null, rateDates: null, leftOut: 4, leftOutIncome: 4, leftOutExpenses: 0 });
  });

  test("entries left out are counted per type, and leftOut is their sum (unit 5.1)", async () => {
    const totals = await convertHistoryTotals(
      lookup(),
      [
        { type: "income", currency: "USD", occurredOn: "2020-01-01", amount: "1.0000", count: 2 },
        { type: "income", currency: "SGD", occurredOn: "2026-12-01", amount: "10.0000", count: 1 },
        { type: "expense", currency: "PHP", occurredOn: "2026-12-09", amount: "5.0000", count: 3 },
      ],
      "SGD",
      NOW,
    );
    expect(totals).toMatchObject({ income: "10.00", expenses: null, leftOut: 5, leftOutIncome: 2, leftOutExpenses: 3 });
  });
});

// Unit 5.2: the dashboard's charts.
describe("convertGroups", () => {
  test("each group's parts at their own dates' rates, one rounding per group, the total as the card's", async () => {
    const result = await convertGroups(
      lookup(),
      [
        { key: "food", currency: "SGD", occurredOn: "2026-12-01", amount: "10.0040", count: 2 },
        // 30 USD on 4 Dec: × 1.40 ÷ 1.05 = 40
        { key: "food", currency: "USD", occurredOn: "2026-12-04", amount: "30.0000", count: 1 },
        // 10.80 USD on 9 Dec: × 1.43 ÷ 1.08 = 14.30
        { key: "rent", currency: "USD", occurredOn: "2026-12-09", amount: "10.8000", count: 1 },
        { key: "rent", currency: "SGD", occurredOn: "2026-12-02", amount: "0.0040", count: 1 },
        // Before the first rate: left out and counted.
        { key: "rent", currency: "USD", occurredOn: "2024-06-01", amount: "99.0000", count: 3 },
      ],
      "SGD",
      NOW,
    );
    expect(result.groups.map((group) => [group.key, group.amount])).toEqual([
      ["food", "50.00"],
      ["rent", "14.30"],
    ]);
    expect(result.groups[0].exact).toBe(`50.004${"0".repeat(17)}`);
    // 50.004 + 14.304 = 64.308: the total rounds once, not 50.00 + 14.30.
    expect(result.total).toBe("64.31");
    expect(result.leftOut).toBe(3);
    expect(result.leftOutBy).toEqual({ rent: 3 });
    expect(result.rateDates).toEqual({ first: "2026-12-04", last: "2026-12-09" });
  });

  test("a group with only unconverted parts is left out; nothing at all: no total", async () => {
    const result = await convertGroups(
      lookup(),
      [{ key: "trip", currency: "PHP", occurredOn: "2026-12-09", amount: "500.0000", count: 2 }],
      "SGD",
      NOW,
    );
    expect(result).toEqual({ groups: [], total: null, leftOut: 2, leftOutBy: { trip: 2 }, rateDates: null });
    expect(await convertGroups(lookup(), [], "SGD", NOW)).toEqual({
      groups: [],
      total: null,
      leftOut: 0,
      leftOutBy: {},
      rateDates: null,
    });
  });
});

describe("convertAccountBalances", () => {
  test("each account at the latest rate, exact and rounded; no-rate accounts listed; the oldest rate date", async () => {
    const result = await convertAccountBalances(
      lookup(),
      [
        { id: "a", balance: "100.00", currency: "SGD" },
        // 50 USD × 1.43 ÷ 1.08 = 66.2037…
        { id: "b", balance: "50.00", currency: "USD" },
        { id: "c", balance: "-10.00", currency: "EUR" },
        { id: "d", balance: "20.00", currency: "PHP" },
      ],
      "SGD",
      NOW,
    );
    expect(result.accounts.map((account) => [account.id, account.amount])).toEqual([
      ["a", "100.00"],
      ["b", "66.20"],
      ["c", "-14.30"],
    ]);
    expect(result.accounts[1].exact).toMatch(/^66\.2037037037/);
    expect(result.missing).toEqual(["d"]);
    expect(result.rateDate).toBe("2026-12-09");
  });

  test("every account in the preferred currency: no rate date, no lookup", async () => {
    const fake = lookup();
    const result = await convertAccountBalances(fake, [{ id: "a", balance: "5.00", currency: "SGD" }], "SGD", NOW);
    expect(result).toEqual({ accounts: [{ id: "a", exact: `5.${"0".repeat(20)}`, amount: "5.00" }], missing: [], rateDate: null });
    expect(fake.calls).toEqual([]);
  });
});
