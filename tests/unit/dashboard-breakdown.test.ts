import { describe, expect, test } from "vitest";

import {
  chartSummary,
  leftOutAccountsText,
  leftOutEntriesText,
  legendLinkName,
  noCategoryEntriesText,
  owingText,
} from "@/components/dashboard/breakdown-text";
import {
  buildAssetBreakdown,
  buildCategoryBreakdown,
  buildSlices,
  chartValue,
  isOtherCategory,
  type AssetAccount,
  type BreakdownItem,
} from "@/lib/dashboard/breakdown";
import type { CategorySum } from "@/lib/db/history";

import { fakeLookup, NOW, TABLE } from "./fx-rate-lookup-fake";

// Unit 5.2: the dashboard's breakdowns. See context/feature-specs/phase-5/5.2-category-and-asset-charts.md.

const lookup = () => fakeLookup(TABLE);
const RANGE = { from: "2026-12-01", to: "2026-12-10" };
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function item(key: string, exact: string, extra: Partial<BreakdownItem> = {}): BreakdownItem {
  return { key, name: key, exact, href: `/x/${key}`, ...extra };
}

describe("buildSlices", () => {
  test("fewer than five: largest first, colour slots in ring order, no Others", () => {
    const slices = buildSlices([item("B", "30"), item("A", "70")], "SGD");
    expect(slices.map((slice) => [slice.name, slice.amount, slice.share, slice.percent, slice.color])).toEqual([
      ["A", "70.00", "0.700000", "70%", 1],
      ["B", "30.00", "0.300000", "30%", 2],
    ]);
  });

  test("exactly five: no Others", () => {
    const slices = buildSlices(["5", "4", "3", "2", "1"].map((value, index) => item(`c${index}`, value)), "SGD");
    expect(slices).toHaveLength(5);
    expect(slices.map((slice) => slice.color)).toEqual([1, 2, 3, 4, 5]);
  });

  test("seven: the five largest plus Others, which sums the rest exactly and rounds once", () => {
    const values = ["100", "90", "80", "70", "60", "0.004", "0.004"];
    const slices = buildSlices(values.map((value, index) => item(`c${index}`, value)), "SGD");
    expect(slices.map((slice) => slice.name)).toEqual(["c0", "c1", "c2", "c3", "c4", "Others"]);
    const others = slices[5];
    // 0.004 + 0.004 = 0.008, rounded once: 0.01 (each alone would round to 0.00).
    expect(others).toMatchObject({ key: "others", amount: "0.01", color: "others", href: null, percent: "<1%" });
  });

  test("items marked Others go into it and never take a named slot; Others is last even when largest", () => {
    const slices = buildSlices(
      [item("Food", "10"), item("none", "500", { name: "Others", href: null, others: true }), item("Rent", "20")],
      "SGD",
    );
    expect(slices.map((slice) => [slice.name, slice.color])).toEqual([
      ["Rent", 1],
      ["Food", 2],
      ["Others", "others"],
    ]);
    expect(slices[2].percent).toBe("94%");
  });

  test("ties go alphabetically ignoring case; ranking uses the exact value, not the rounded one", () => {
    const slices = buildSlices(
      [item("banana", "10.004"), item("Apple", "10.004"), item("cherry", "10.0049"), item("date", "10.0051")],
      "SGD",
    );
    expect(slices.map((slice) => slice.name)).toEqual(["date", "cherry", "Apple", "banana"]);
    // cherry and Apple both show 10.00 but cherry ranks first.
    expect(slices[1].amount).toBe("10.00");
  });

  test("values that aren't above zero are left out", () => {
    const slices = buildSlices([item("a", "92"), item("b", "8"), item("c", "0"), item("d", "-5")], "SGD");
    expect(slices.map((slice) => [slice.name, slice.percent])).toEqual([
      ["a", "92%"],
      ["b", "8%"],
    ]);
  });

  test("one slice is 100%", () => {
    expect(buildSlices([item("a", "5")], "SGD")[0]).toMatchObject({ share: "1.000000", percent: "100%" });
  });
});

describe("chartValue", () => {
  test("is the only number: the share's value, for drawing", () => {
    expect(chartValue("0.421875")).toBe(0.421875);
    const slices = buildSlices([item("a", "1"), item("b", "2")], "SGD");
    // Every field of a slice is text; nothing a slice carries is a number.
    for (const slice of slices) {
      for (const [key, value] of Object.entries(slice)) {
        if (key !== "color") {
          expect(typeof value === "string" || value === null).toBe(true);
        }
      }
    }
  });
});

describe("isOtherCategory (O-1)", () => {
  test("the user's own Other, ignoring case and spaces; not Others or anything else", () => {
    expect(isOtherCategory("Other")).toBe(true);
    expect(isOtherCategory(" other ")).toBe(true);
    expect(isOtherCategory("Others")).toBe(false);
    expect(isOtherCategory("Other income")).toBe(false);
    expect(isOtherCategory(null)).toBe(false);
  });
});

function sum(partial: Partial<CategorySum> & Pick<CategorySum, "amount">): CategorySum {
  return {
    type: "expense",
    categoryId: null,
    categoryName: null,
    currency: "SGD",
    occurredOn: "2026-12-05",
    count: 1,
    ...partial,
  };
}

describe("buildCategoryBreakdown", () => {
  test("no entries of the type: empty", async () => {
    const sums = [sum({ type: "income", categoryId: ID(1), categoryName: "Salary", amount: "100.0000" })];
    expect(await buildCategoryBreakdown(lookup(), sums, "expense", RANGE, "SGD", NOW)).toEqual({ kind: "empty", type: "expense" });
    expect(await buildCategoryBreakdown(lookup(), [], "income", null, "SGD", NOW)).toEqual({ kind: "empty", type: "income" });
  });

  test("no category, transfer fees and the user's Other land in Others; named ones link to the filtered history", async () => {
    const sums = [
      sum({ categoryId: ID(1), categoryName: "Food", amount: "300.0000" }),
      sum({ categoryId: ID(1), categoryName: "Food", amount: "20.0000", occurredOn: "2026-12-06", count: 2 }),
      // 30 USD on 4 Dec: 40 SGD.
      sum({ categoryId: ID(2), categoryName: "Rent", amount: "30.0000", currency: "USD", occurredOn: "2026-12-04" }),
      sum({ categoryId: null, amount: "5.0000", count: 3 }),
      sum({ categoryId: ID(3), categoryName: "Other", amount: "15.0000" }),
      sum({ type: "income", categoryId: ID(9), categoryName: "Salary", amount: "999.0000" }),
    ];
    const breakdown = await buildCategoryBreakdown(lookup(), sums, "expense", RANGE, "SGD", NOW);
    expect(breakdown.kind).toBe("chart");
    if (breakdown.kind !== "chart") return;
    expect(breakdown.total).toBe("380.00");
    expect(breakdown.leftOut).toBe(0);
    expect(breakdown.slices.map((slice) => [slice.name, slice.amount, slice.percent, slice.href])).toEqual([
      ["Food", "320.00", "84%", `/transactions?from=2026-12-01&to=2026-12-10&type=expense&category=${ID(1)}`],
      ["Rent", "40.00", "11%", `/transactions?from=2026-12-01&to=2026-12-10&type=expense&category=${ID(2)}`],
      ["Others", "20.00", "5%", null],
    ]);
  });

  test("All time with nothing recorded has no dates in the links", async () => {
    const breakdown = await buildCategoryBreakdown(
      lookup(),
      [sum({ type: "income", categoryId: ID(1), categoryName: "Salary", amount: "1.0000" })],
      "income",
      null,
      "SGD",
      NOW,
    );
    expect(breakdown.kind === "chart" && breakdown.slices[0].href).toBe(`/transactions?type=income&category=${ID(1)}`);
  });

  test("entries with no rate are left out and counted; every entry left out: unavailable", async () => {
    const partly = await buildCategoryBreakdown(
      lookup(),
      [
        sum({ categoryId: ID(1), categoryName: "Food", amount: "10.0000" }),
        sum({ categoryId: ID(2), categoryName: "Trip", amount: "500.0000", currency: "PHP", count: 4 }),
      ],
      "expense",
      RANGE,
      "SGD",
      NOW,
    );
    expect(partly).toMatchObject({ kind: "chart", total: "10.00", leftOut: 4 });
    expect(partly.kind === "chart" && partly.slices.map((slice) => slice.name)).toEqual(["Food"]);
    const none = await buildCategoryBreakdown(
      lookup(),
      [sum({ categoryId: ID(2), categoryName: "Trip", amount: "500.0000", currency: "PHP", count: 2 })],
      "expense",
      RANGE,
      "SGD",
      NOW,
    );
    expect(none).toEqual({ kind: "unavailable", type: "expense", leftOut: 2 });
  });
});

function account(id: number, name: string, balance: string, currency = "SGD", archived = false): AssetAccount {
  return { id: ID(id), name, balance, currency, archived };
}

describe("buildAssetBreakdown", () => {
  test("active accounts with money in them, at the latest rate; owing, zero and archived ones aren't slices", async () => {
    const breakdown = await buildAssetBreakdown(
      lookup(),
      [
        account(1, "Bank", "1000.00"),
        // 50 USD: 66.2037… SGD.
        account(2, "Brokerage cash", "50.00", "USD"),
        account(3, "Card", "-340.00"),
        account(4, "Loan", "-10.00", "EUR"),
        account(5, "Empty", "0.00"),
        account(6, "Old", "900.00", "SGD", true),
      ],
      "SGD",
      NOW,
    );
    expect(breakdown.kind).toBe("chart");
    expect(breakdown.total).toBe("1066.20");
    expect(breakdown.slices.map((slice) => [slice.name, slice.amount, slice.href])).toEqual([
      ["Bank", "1000.00", `/accounts/${ID(1)}`],
      ["Brokerage cash", "66.20", `/accounts/${ID(2)}`],
    ]);
    // 340 + 14.30, without the sign.
    expect(breakdown.owing).toEqual({ count: 2, amount: "354.30" });
    expect(breakdown.leftOut).toBe(0);
  });

  test("accounts with no rate are counted; only owing accounts: empty with the note; money only in no-rate accounts: unavailable", async () => {
    const counted = await buildAssetBreakdown(
      lookup(),
      [account(1, "Bank", "10.00"), account(2, "Manila", "100.00", "PHP")],
      "SGD",
      NOW,
    );
    expect(counted).toMatchObject({ kind: "chart", leftOut: 1 });
    const owing = await buildAssetBreakdown(lookup(), [account(1, "Card", "-5.00")], "SGD", NOW);
    expect(owing).toMatchObject({ kind: "empty", owing: { count: 1, amount: "5.00" }, total: null, slices: [] });
    expect(await buildAssetBreakdown(lookup(), [], "SGD", NOW)).toMatchObject({ kind: "empty", owing: null, leftOut: 0 });
    const unavailable = await buildAssetBreakdown(lookup(), [account(2, "Manila", "100.00", "PHP")], "SGD", NOW);
    expect(unavailable).toMatchObject({ kind: "unavailable", leftOut: 1 });
  });

  test("more than five accounts: five plus Others", async () => {
    const accounts = [600, 500, 400, 300, 200, 100, 50].map((value, index) => account(index + 1, `A${index}`, `${value}.00`));
    const breakdown = await buildAssetBreakdown(lookup(), accounts, "SGD", NOW);
    expect(breakdown.slices.map((slice) => [slice.name, slice.amount])).toEqual([
      ["A0", "600.00"],
      ["A1", "500.00"],
      ["A2", "400.00"],
      ["A3", "300.00"],
      ["A4", "200.00"],
      ["Others", "150.00"],
    ]);
  });
});

describe("wording", () => {
  const TODAY = "2026-12-10";
  test("the empty lines follow the period", () => {
    expect(noCategoryEntriesText("expense", { kind: "month", month: "2026-12" }, TODAY)).toBe("No expenses this month.");
    expect(noCategoryEntriesText("income", { kind: "month", month: "2026-11" }, TODAY)).toBe("No income in November 2026.");
    expect(noCategoryEntriesText("expense", { kind: "year", year: 2025 }, TODAY)).toBe("No expenses in 2025.");
    expect(noCategoryEntriesText("income", { kind: "all" }, TODAY)).toBe("No income yet.");
  });

  test("the notes", () => {
    expect(leftOutEntriesText(0)).toBeNull();
    expect(leftOutEntriesText(1)).toBe("Leaves out 1 entry with no exchange rate.");
    expect(leftOutEntriesText(1200)).toBe("Leaves out 1,200 entries with no exchange rate.");
    expect(leftOutAccountsText(1)).toBe("Leaves out 1 account with no exchange rate.");
    expect(leftOutAccountsText(2)).toBe("Leaves out 2 accounts with no exchange rate.");
    expect(owingText(null, "SGD")).toBeNull();
    expect(owingText({ count: 1, amount: "340.00" }, "SGD")).toBe("Doesn't count 1 account that owes SGD 340.00.");
    expect(owingText({ count: 2, amount: "340.00" }, "SGD")).toBe("Doesn't count 2 accounts that owe SGD 340.00.");
  });

  test("the accessible summary and a label link's name", () => {
    const slices = buildSlices([item("Food", "42"), item("Rent", "58")], "SGD");
    expect(chartSummary("Expenses by category", "SGD 100.00", slices)).toBe(
      "Expenses by category, SGD 100.00 in total: Rent 58%, Food 42%.",
    );
    expect(legendLinkName(slices[1], "SGD", "View transactions.")).toBe("Food, SGD 42.00, 42%. View transactions.");
  });
});
