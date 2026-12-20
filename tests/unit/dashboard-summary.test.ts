import { describe, expect, test } from "vitest";

import { buildSummary } from "@/lib/dashboard/summary";
import type { HistorySum } from "@/lib/fx/conversion";

import { fakeLookup, NOW, TABLE } from "./fx-rate-lookup-fake";

// Unit 5.1: the dashboard's Income, Expenses and Savings (Questions B and C), built from the history's sums
// with the fake rate lookup. See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, The figures and
// States.

const lookup = () => fakeLookup(TABLE);

function sum(type: HistorySum["type"], currency: string, occurredOn: string, amount: string, count = 1): HistorySum {
  return { type, currency, occurredOn, amount, count };
}

describe("buildSummary", () => {
  test("nothing in the period: zeros, empty, and no lookup", async () => {
    const fake = lookup();
    const summary = await buildSummary(fake, [], "SGD", NOW);
    expect(summary).toEqual({
      currency: "SGD",
      income: { kind: "amount", amount: "0.00" },
      expenses: { kind: "amount", amount: "0.00" },
      savings: { kind: "amount", amount: "0.00" },
      totals: null,
      empty: true,
    });
    expect(fake.calls).toEqual([]);
    expect((await buildSummary(lookup(), [], "JPY", NOW)).income).toEqual({ kind: "amount", amount: "0" });
  });

  test("several currencies, each at its own date's rate; savings is income minus expenses as shown", async () => {
    const summary = await buildSummary(
      lookup(),
      [
        sum("income", "SGD", "2026-12-01", "2500.0000"),
        // 30 USD on 4 Dec: × 1.40 ÷ 1.05 = 40
        sum("expense", "USD", "2026-12-04", "30.0000", 2),
        // 10.80 USD on 9 Dec: × 1.43 ÷ 1.08 = 14.30
        sum("expense", "USD", "2026-12-09", "10.8000"),
        sum("expense", "SGD", "2026-12-02", "5.0000"),
      ],
      "SGD",
      NOW,
    );
    expect(summary.income).toEqual({ kind: "amount", amount: "2500.00" });
    expect(summary.expenses).toEqual({ kind: "amount", amount: "59.30" });
    expect(summary.savings).toEqual({ kind: "amount", amount: "2440.70" });
    expect(summary.empty).toBe(false);
    expect(summary.totals?.rateDates).toEqual({ first: "2026-12-04", last: "2026-12-09" });
  });

  test("negative and zero savings", async () => {
    const negative = await buildSummary(
      lookup(),
      [sum("income", "SGD", "2026-12-01", "100.0000"), sum("expense", "SGD", "2026-12-02", "220.5000")],
      "SGD",
      NOW,
    );
    expect(negative.savings).toEqual({ kind: "amount", amount: "-120.50" });
    const zero = await buildSummary(
      lookup(),
      [sum("income", "SGD", "2026-12-01", "12.3400"), sum("expense", "SGD", "2026-12-02", "12.3400")],
      "SGD",
      NOW,
    );
    expect(zero.savings).toEqual({ kind: "amount", amount: "0.00" });
  });

  test("only expenses: income is zero and savings negative", async () => {
    const summary = await buildSummary(lookup(), [sum("expense", "SGD", "2026-12-02", "45.0000")], "SGD", NOW);
    expect(summary.income).toEqual({ kind: "amount", amount: "0.00" });
    expect(summary.expenses).toEqual({ kind: "amount", amount: "45.00" });
    expect(summary.savings).toEqual({ kind: "amount", amount: "-45.00" });
    expect(summary.totals?.rateDates).toBeNull();
  });

  test("every income without a rate: income and savings unavailable, expenses shown", async () => {
    const summary = await buildSummary(
      lookup(),
      [sum("income", "PHP", "2026-12-09", "1000.0000", 2), sum("expense", "SGD", "2026-12-02", "10.0000")],
      "SGD",
      NOW,
    );
    expect(summary.income).toEqual({ kind: "unavailable" });
    expect(summary.expenses).toEqual({ kind: "amount", amount: "10.00" });
    expect(summary.savings).toEqual({ kind: "unavailable" });
    expect(summary.totals?.leftOut).toBe(2);
  });

  test("some entries without a rate: the figures from the rest, and the count", async () => {
    const summary = await buildSummary(
      lookup(),
      [
        sum("income", "SGD", "2026-12-01", "100.0000"),
        sum("income", "PHP", "2026-12-09", "1000.0000", 3),
        sum("expense", "SGD", "2026-12-02", "40.0000"),
      ],
      "SGD",
      NOW,
    );
    expect(summary.income).toEqual({ kind: "amount", amount: "100.00" });
    expect(summary.savings).toEqual({ kind: "amount", amount: "60.00" });
    expect(summary.totals?.leftOut).toBe(3);
  });

  test("into a 0-decimal currency", async () => {
    // 10 USD on 9 Dec into JPY: × 162.5 ÷ 1.08 = 1504.6…; 1000 JPY of expenses
    const summary = await buildSummary(
      lookup(),
      [sum("income", "USD", "2026-12-09", "10.0000"), sum("expense", "JPY", "2026-12-09", "1000.0000")],
      "JPY",
      NOW,
    );
    expect(summary.income).toEqual({ kind: "amount", amount: "1505" });
    expect(summary.expenses).toEqual({ kind: "amount", amount: "1000" });
    expect(summary.savings).toEqual({ kind: "amount", amount: "505" });
  });
});
