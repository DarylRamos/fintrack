import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { BudgetsCard } from "@/components/dashboard/budgets-card";
import {
  headlineText,
  insightTexts,
  moreNearingText,
  moreOverText,
  nearingText,
} from "@/components/dashboard/budgets-message-text";
import { BudgetsYearCard } from "@/components/dashboard/budgets-year-card";
import {
  chartSummary,
  resultText,
  verdictNotes,
  verdictText,
  yearResultText,
} from "@/components/dashboard/budgets-year-text";
import type { BudgetMessage, Headline, NearingBudget, OverBudget } from "@/lib/budgets/insights";
import { type BudgetPeriod, type MonthResult, periodChart, type PeriodVerdict } from "@/lib/budgets/year";
import { monthsBetween } from "@/lib/budgets/limits-by-month";
import { budgetTotal } from "@/lib/budgets/total";
import { budgetMonth, budgetMonthOf, budgetUsage } from "@/lib/budgets/usage";

// Unit 6.4: the dashboard's budgets message, in words and rendered, with react-dom/server in Vitest's node
// environment. See context/feature-specs/phase-6/6.4-budget-summary-on-the-dashboard.md.

const NBSP = "\u00a0";
const MONTH = budgetMonth("2026-12-29");

function item(name: string, spent: string, limit = "400.00") {
  const usage = budgetUsage(spent, limit, 80, "SGD");
  if (usage.kind !== "amount") {
    throw new Error("expected figures");
  }
  return { budget: { id: `id-${name}`, category: { id: `c-${name}`, name }, limit, currency: "SGD", alertPercent: 80, repeats: true }, usage };
}

const overGroceries: OverBudget = {
  item: item("Groceries", "445.00"),
  insights: {
    crossed: { date: "2026-12-18", ahead: false },
    biggestDay: { date: "2026-12-12", amount: "210.00", percent: "47%" },
    lastMonth: { kind: "more", by: "85.00" },
  },
};

function nearing(left: string | null, perDay: string | null): NearingBudget {
  return { item: item("Groceries", "328.00"), left, perDay };
}

function message(overrides: Partial<BudgetMessage>): BudgetMessage {
  return {
    headline: { kind: "none" },
    over: [],
    moreOver: 0,
    nearing: [],
    moreNearing: 0,
    leftOut: 0,
    ...overrides,
  };
}

function html(node: ReactNode): string {
  return renderToStaticMarkup(node).replaceAll("&#x27;", "'");
}

function render(
  overrides: Partial<BudgetMessage>,
  props: Partial<Omit<Parameters<typeof BudgetsCard>[0], "message">> = {},
): string {
  const data = message(overrides);
  return html(
    <BudgetsCard
      message={data}
      total={null}
      outside={null}
      leftOut={data.leftOut}
      month={MONTH}
      anyBudgets={false}
      currency="SGD"
      {...props}
    />,
  );
}

describe("wording", () => {
  const within = { kind: "within", total: 5, onlyName: null, left: "640.00", lastDay: false } as const;

  test.each<[Headline, string | null]>([
    [{ kind: "none" }, null],
    [{ kind: "over", names: ["Groceries"] }, "You're over budget in Groceries."],
    [{ kind: "over", names: ["Groceries", "Dining out"] }, "You're over budget in Groceries and Dining out."],
    [{ kind: "over", names: ["A", "B", "C"] }, "You're over budget in 3 categories."],
    [{ kind: "uncounted" }, "No budget is over its limit so far, but some spending couldn't be counted."],
    [{ kind: "unspent" }, "Nothing spent from your budgets yet this month."],
    [{ kind: "close", total: 5, close: 1, onlyName: null }, "You're within all 5 budgets so far. 1 is close to its limit."],
    [{ kind: "close", total: 2, close: 2, onlyName: null }, "You're within both budgets so far. 2 are close to their limits."],
    [{ kind: "close", total: 1, close: 1, onlyName: "Rent" }, "You're within your Rent budget so far, but it's close to the limit."],
    [within, "Well done! You're within all 5 budgets so far."],
    [{ ...within, total: 1, onlyName: "Rent" }, "Well done! You're within your Rent budget so far."],
    [{ ...within, lastDay: true }, "Congratulations! You stayed within all 5 budgets in December."],
  ])("%o", (headline, text) => {
    expect(headlineText(headline, MONTH)).toBe(text);
  });

  test("how many more", () => {
    expect(moreOverText(2)).toBe("And 2 more over budget.");
    expect(moreNearingText(1)).toBe("And 1 more close to its limit.");
    expect(moreNearingText(2)).toBe("And 2 more close to their limits.");
    expect(moreNearingText(1, true)).toBe("1 is close to its limit.");
    expect(moreNearingText(3, true)).toBe("3 are close to their limits.");
  });

  test("the insights, and only those that apply", () => {
    expect(insightTexts(overGroceries.insights, "2026-11", "SGD")).toEqual([
      "Went over on 18 Dec",
      `Biggest day 12 Dec (SGD${NBSP}210.00)`,
      `SGD${NBSP}85.00 more than all of November`,
    ]);
    expect(
      insightTexts(
        { crossed: { date: "2026-12-30", ahead: true }, biggestDay: null, lastMonth: { kind: "less", amount: "520.00" } },
        "2026-11",
        "SGD",
      ),
    ).toEqual(["Goes over on 30 Dec, counting entries dated ahead", "Less than November"]);
    expect(insightTexts({ crossed: null, biggestDay: null, lastMonth: { kind: "none" } }, "2026-11", "SGD")).toEqual([
      "Nothing in November",
    ]);
    expect(insightTexts({ crossed: null, biggestDay: null, lastMonth: null }, "2026-11", "SGD")).toEqual([]);
  });

  test("close to a limit", () => {
    expect(nearingText(nearing("72.00", "24.00"), "SGD")).toBe(
      `Groceries is close to its limit: SGD${NBSP}72.00 left, about SGD${NBSP}24.00 a day.`,
    );
    expect(nearingText(nearing("72.00", null), "SGD")).toBe(`Groceries is close to its limit: SGD${NBSP}72.00 left.`);
    expect(nearingText(nearing(null, null), "SGD")).toBe("Groceries has reached its limit.");
  });
});

describe("the card", () => {
  test("a congratulation: the title, the month, View all, and nothing else", () => {
    const html = render({ headline: { kind: "within", total: 5, onlyName: null, left: "640.00", lastDay: false } });
    expect(html).toContain("Well done!");
    expect(html).toContain("text-success");
    expect(html).toMatch(/<h3[^>]*>Budgets<\/h3>/);
    expect(html).toContain("December 2026 · 2 days left");
    expect(html).toMatch(/<a[^>]*href="\/budgets"[^>]*>View all budgets<\/a>/);
    expect(html).not.toContain("<li");
    expect(html).not.toContain("exchange rate");
  });

  test("over budget: the amount over, the facts on one line, the link, close to a limit and the note", () => {
    const html = render({
      headline: { kind: "over", names: ["Groceries"] },
      over: [overGroceries],
      moreOver: 2,
      nearing: [nearing("72.00", "24.00")],
      moreNearing: 1,
      leftOut: 2,
    });
    expect(html).toContain("You're over budget in Groceries.");
    expect(html).toMatch(/<a[^>]*href="\/budgets\/id-Groceries"[^>]*>Groceries<\/a>/);
    expect(html).toContain(`SGD${NBSP}45.00 over`);
    expect(html).toContain(
      `Went over on 18 Dec · Biggest day 12 Dec (SGD${NBSP}210.00) · SGD${NBSP}85.00 more than all of November`,
    );
    expect(html).toContain("And 2 more over budget.");
    expect(html).toContain("Groceries is close to its limit");
    expect(html).toContain("And 1 more close to its limit.");
    expect(html).toContain("Leaves out 2 entries with no exchange rate.");
    expect(html).not.toContain("Well done");
  });

  test("three lines at most: those over their limits first, the rest counted", () => {
    const over = ["A", "B", "C"].map((name) => ({ ...overGroceries, item: item(name, "445.00") }));
    const headline = { kind: "over", names: ["A", "B", "C"] } satisfies Headline;
    const full = render({ headline, over, nearing: [nearing("72.00", null)], moreNearing: 1 });
    expect(full).not.toContain("Groceries is close to its limit");
    expect(full).toContain("2 are close to their limits.");
    const two = render({ headline, over: over.slice(0, 2), nearing: [nearing("72.00", null), { ...nearing("5.00", null), item: item("Rent", "395.00") }] });
    expect(two).toContain("Groceries is close to its limit");
    expect(two).not.toContain("Rent is close");
    expect(two).toContain("And 1 more close to its limit.");
  });

  test("no budgets: one sentence and one link", () => {
    const html = render({});
    expect(html).toContain("No budgets yet. Set a monthly limit for a spending category.");
    expect(html).toMatch(/<a[^>]*href="\/budgets"[^>]*>Go to Budgets<\/a>/);
    expect(html).not.toContain("View all budgets");
    expect(html).not.toContain("days left");
  });
});

// Unit 6.5: any month, a year and All time. See context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md.
describe("a finished month", () => {
  const NOVEMBER = budgetMonthOf("2026-11", "2026-12-29");

  test.each<[Headline, string]>([
    [{ kind: "over", names: ["Groceries"] }, "You went over budget in Groceries in November."],
    [{ kind: "over", names: ["A", "B", "C"] }, "You went over budget in 3 categories in November."],
    [{ kind: "uncounted" }, "No budget went over its limit in November, but some spending couldn't be counted."],
    [{ kind: "unspent" }, "Nothing was spent from your budgets in November."],
    [
      { kind: "within", total: 5, onlyName: null, left: "640.00", lastDay: true },
      "Congratulations! You stayed within all 5 budgets in November.",
    ],
  ])("%o", (headline, text) => {
    expect(headlineText(headline, NOVEMBER)).toBe(text);
  });

  test("the card is in the past, and its links are that month's", () => {
    const card = render(
      { headline: { kind: "over", names: ["Groceries"] }, over: [overGroceries] },
      { month: NOVEMBER },
    );
    expect(card).toContain('aria-label="View transactions in Groceries, November 2026"');
    expect(card).toContain('href="/budgets?month=2026-11"');
    expect(card).toMatch(/href="\/transactions\?[^"]*from=2026-11-01/);
    expect(card).not.toContain("/budgets/id-Groceries");
    expect(card).not.toContain("days left");
  });

  test("a month without budgets, when there are some in others", () => {
    expect(render({}, { month: NOVEMBER, anyBudgets: true })).toContain("No budgets for November 2026.");
  });
});

describe("the total and what is outside it", () => {
  const outside = {
    total: "335.00",
    categories: [
      { id: "t", name: "Transport", amount: "200.00" },
      { id: "g", name: "Gifts", amount: "90.00" },
      { id: null, name: null, amount: "30.00" },
      { id: "x", name: "Fees", amount: "15.00" },
    ],
  };

  test("both show under the message, and the note says it isn't in the budget", () => {
    const card = render(
      { headline: { kind: "within", total: 1, onlyName: "Groceries", left: "300.00", lastDay: false } },
      { total: budgetTotal([item("Groceries", "100.00")], "SGD"), outside, leftOut: 1 },
    );
    expect(card).toContain("Total budget");
    expect(card).toContain(`>SGD${NBSP}100.00</span> of SGD${NBSP}400.00`);
    expect(card).toContain("Not part of your budget:");
    expect(card).toContain(`SGD${NBSP}335.00 in categories without a budget.`);
    expect(card).toContain("Leaves out 1 entry with no exchange rate.");
    // Short: no list of categories, and no second explanation of the total.
    expect(card).not.toContain("Transport");
    expect(card).not.toContain("Counts only categories");
  });

  test("nothing outside, no note", () => {
    expect(render({ headline: { kind: "unspent" } })).not.toContain("Not part of your budget");
  });
});

describe("a year and All time", () => {
  const verdict: PeriodVerdict = { judged: 11, within: 9, over: 2, uncounted: 0, onlyMonth: null, running: null };
  const running = { month: "2026-12", state: "within" } as const;

  test.each<[Partial<PeriodVerdict>, string, string[]]>([
    [{ running }, "You stayed within budget in 9 of 11 months with a budget.", ["December is within budget so far."]],
    [{ within: 11, over: 0 }, "Congratulations! You stayed within budget in all 11 months with a budget.", []],
    [{ within: 0, over: 11 }, "You went over budget in all 11 months with a budget.", []],
    [{ within: 8, uncounted: 1 }, "You stayed within budget in 8 of 11 months with a budget.", ["1 month has spending that couldn't be counted."]],
    [{ judged: 1, within: 1, over: 0, onlyMonth: "2026-11" }, "Congratulations! You stayed within budget in November 2026.", []],
    [{ judged: 1, within: 0, over: 1, onlyMonth: "2026-12" }, "You went over budget in December 2026.", []],
    [
      { judged: 1, within: 0, over: 0, uncounted: 1, onlyMonth: "2026-11" },
      "No budget went over its limit in November 2026, but some spending couldn't be counted.",
      [],
    ],
    [{ judged: 0, within: 0, over: 0, running }, "December is within budget so far.", []],
  ])("%o", (change, headline, notes) => {
    const full = { ...verdict, ...change };
    expect(verdictText(full)).toBe(headline);
    expect(verdictNotes(full)).toEqual(notes);
  });

  test("results in words", () => {
    const over = ["A", "B", "C", "D"].map((name) => ({ name, by: "1.00" }));
    const point = { key: "2026-10", running: false, over, monthsOver: 1, monthsBudgeted: 1 } as never as Parameters<
      typeof resultText
    >[0];
    expect(resultText({ ...point, state: "over" }, "month")).toBe("Over in A, B, C and 1 more");
    expect(resultText({ ...point, state: "within", running: true }, "month")).toBe("Within budget so far");
    expect(resultText({ ...point, state: "ahead" }, "month")).toBe("Still to come");
    expect(resultText({ ...point, state: "empty" }, "month")).toBe("No budgets");
    expect(yearResultText({ state: "over", monthsOver: 3, monthsBudgeted: 12 })).toBe("Over budget in 3 of 12 months");
    expect(yearResultText({ state: "within", monthsOver: 0, monthsBudgeted: 12 })).toBe("Within budget in all 12 months");
    expect(yearResultText({ state: "empty", monthsOver: 0, monthsBudgeted: 0 })).toBe("No budgets");
  });

  function month(key: string, spent: string, overBy: MonthResult["over"] = []): MonthResult {
    return {
      month: key,
      state: overBy.length > 0 ? "over" : "within",
      running: key === "2026-12",
      total: item("x", spent).usage,
      over: overBy,
      outside: null,
    };
  }
  const period: BudgetPeriod = {
    months: [month("2026-10", "300.00", [{ name: "Groceries", by: "45.00" }]), month("2026-11", "200.00"), month("2026-12", "10.00")],
    total: item("x", "510.00", "1200.00").usage,
    outside: { total: "20.00", categories: [{ id: "g", name: "Gifts", amount: "20.00" }] },
    leftOut: 0,
  };

  test("a year's card: the headline, the total, the chart with its table of links, the note", () => {
    const chart = periodChart(period, monthsBetween("2026-01", "2026-12"), "2026-12", "SGD");
    const card = html(<BudgetsYearCard period={period} chart={chart} year="2026" currency="SGD" />);
    expect(card).toContain("You stayed within budget in 1 of 2 months with a budget.");
    expect(card).toContain("December is within budget so far.");
    expect(card).toContain(`>SGD${NBSP}510.00</span> of SGD${NBSP}1,200.00`);
    expect(chartSummary(chart, "2026")).toBe(
      "Spending against budget by month, 2026. Over budget in October 2026. Within budget in 2 months.",
    );
    expect(card).toContain('aria-label="Spending against budget by month, 2026.');
    // The legend's words, and every month in the table, newest first.
    expect(card).toContain("Within budget</li>");
    expect(card).toContain("Over budget</li>");
    expect(card).toContain("Show as table");
    expect(card.match(/scope="row"/g)).toHaveLength(12);
    expect(card.indexOf(">December 2026</a>")).toBeLessThan(card.indexOf(">January 2026</a>"));
    expect(card).toContain("Over in Groceries");
    expect(card).toMatch(/href="\/dashboard\?month=2026-10"[^>]*>October 2026<\/a>/);
    expect(card).toContain("Not part of your budget:");
  });

  test("All time: each year's count, with a link to it", () => {
    const chart = periodChart(period, ["2026"], "2026-12", "SGD");
    const card = html(<BudgetsYearCard period={period} chart={chart} year={null} currency="SGD" />);
    expect(card).toContain("Spending against budget by year");
    expect(card).toMatch(/href="\/dashboard\?year=2026"[^>]*>2026<\/a>/);
    expect(card).toContain("Over budget in 1 of 3 months");
  });

  test("no budgets in the period", () => {
    const none: BudgetPeriod = { months: [], total: null, outside: null, leftOut: 0 };
    const chart = periodChart(none, monthsBetween("2025-01", "2025-12"), "2026-12", "SGD");
    expect(html(<BudgetsYearCard period={none} chart={chart} year="2025" currency="SGD" />)).toContain("No budgets in 2025.");
    expect(html(<BudgetsYearCard period={none} chart={chart} year={null} currency="SGD" />)).toContain("No budgets yet.");
  });
});
