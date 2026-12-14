import { describe, expect, test } from "vitest";

import { convertBalances, convertHistoryTotals, convertLatest, convertOnDate } from "@/lib/fx/conversion";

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
    });
  });

  test("only one type matched: the other is null; nothing converted: no rate dates", async () => {
    const totals = await convertHistoryTotals(
      lookup(),
      [{ type: "expense", currency: "SGD", occurredOn: "2026-12-01", amount: "12.3400", count: 2 }],
      "SGD",
      NOW,
    );
    expect(totals).toEqual({ currency: "SGD", income: null, expenses: "12.34", rateDates: null, leftOut: 0 });
  });

  test("every entry without a rate: no totals, only the count", async () => {
    const totals = await convertHistoryTotals(
      lookup(),
      [{ type: "income", currency: "USD", occurredOn: "2020-01-01", amount: "1.0000", count: 4 }],
      "SGD",
      NOW,
    );
    expect(totals).toEqual({ currency: "SGD", income: null, expenses: null, rateDates: null, leftOut: 4 });
  });
});
