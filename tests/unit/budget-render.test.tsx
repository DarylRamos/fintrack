import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

import { BudgetDetailsView } from "@/components/budgets/budget-details-view";
import { BudgetForm } from "@/components/budgets/budget-form";
import { BudgetListView } from "@/components/budgets/budget-list-view";
import { BudgetRow } from "@/components/budgets/budget-row";
import {
  alertLevelText,
  budgetRowLabel,
  deleteDescription,
  meterText,
  monthLine,
  overCountText,
  remainingText,
  repeatHelp,
} from "@/components/budgets/budget-text";
import { UsageBar, UsageLine } from "@/components/budgets/usage-bar";
import { currencyDescription } from "@/components/profile/profile-form";
import type { BudgetUsageItem } from "@/lib/budgets/build";
import { budgetTotal } from "@/lib/budgets/total";
import { budgetMonth, budgetMonthOf, budgetUsage } from "@/lib/budgets/usage";
import type { BudgetView } from "@/lib/db/budgets";

// Unit 6.1: the Budgets page, a row in each state, the usage bar, a budget's page and the budget form, rendered
// with react-dom/server in Vitest's node environment (code-standards.md). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/budgets",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/app/(app)/budgets/actions", () => ({
  createBudget: vi.fn(),
  updateBudget: vi.fn(),
  deleteBudget: vi.fn(),
}));

vi.mock("@/app/(app)/profile/actions", () => ({ updateProfile: vi.fn() }));

const NBSP = "\u00a0";

function budget(overrides: Partial<BudgetView> = {}): BudgetView {
  return {
    id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10",
    category: { id: "c1", name: "Groceries" },
    limit: "400.00",
    currency: "SGD",
    alertPercent: 80,
    repeats: true,
    ...overrides,
  };
}

function item(spent: string, overrides: Partial<BudgetView> = {}): BudgetUsageItem {
  const view = budget(overrides);
  return { budget: view, usage: budgetUsage(spent, view.limit, view.alertPercent, "SGD") };
}

function figures(entry: BudgetUsageItem) {
  if (entry.usage.kind !== "amount") {
    throw new Error("expected figures");
  }
  return entry.usage;
}

describe("wording", () => {
  test("the figures, in words", () => {
    const nearing = figures(item("328.00"));
    expect(remainingText(nearing, "SGD")).toBe(`SGD${NBSP}72.00 left · 82%`);
    expect(remainingText(figures(item("425.00")), "SGD")).toBe(`SGD${NBSP}25.00 over · 106%`);
    expect(meterText(nearing, "SGD")).toBe(`SGD${NBSP}328.00 of SGD${NBSP}400.00, 82%, nearing limit`);
    expect(meterText(figures(item("10.00")), "SGD")).toBe(`SGD${NBSP}10.00 of SGD${NBSP}400.00, 3%`);
    expect(budgetRowLabel("Groceries", nearing, "400.00", "SGD")).toBe(
      `Groceries, SGD${NBSP}328.00 of SGD${NBSP}400.00, 82%, nearing limit`,
    );
    expect(budgetRowLabel("Travel", { kind: "unavailable" }, "400.00", "SGD")).toBe(
      `Travel, monthly limit SGD${NBSP}400.00, spending not available`,
    );
    expect(alertLevelText(80, "320.00", "SGD")).toBe(`80%, at SGD${NBSP}320.00`);
    expect(deleteDescription("Groceries")).toBe(
      "Groceries has no limit from this month on. Earlier months keep their results, and your transactions don't change. This can't be undone.",
    );
    expect(repeatHelp(true, "December 2026")).toBe("This limit carries into later months until you change it.");
    expect(repeatHelp(false, "December 2026")).toBe("This budget is for December 2026 only.");
    expect([overCountText(1), overCountText(2)]).toEqual(["1 category is over budget.", "2 categories are over budget."]);
    expect(budgetRowLabel("Travel", { kind: "unavailable" }, "400.00", "SGD")).toContain(
      "not available",
    );
  });

  test("the month line", () => {
    expect(monthLine(budgetMonth("2026-12-24"))).toBe("December 2026 · 7 days left");
    expect(monthLine(budgetMonth("2026-12-30"))).toBe("December 2026 · 1 day left");
    expect(monthLine(budgetMonthOf("2026-11", "2026-12-24"))).toBe("November 2026");
    expect(monthLine(budgetMonth("2026-12-31"))).toBe("Last day of December 2026");
  });

  test("the Profile page's currency helper mentions budgets only when there are some", () => {
    expect(currencyDescription(0)).not.toContain("budget");
    expect(currencyDescription(1)).toMatch(/Changing it also converts your budget limit at the latest rate\.$/);
    expect(currencyDescription(3)).toMatch(/Changing it also converts your 3 budget limits at the latest rate\.$/);
  });
});

describe("the usage bar", () => {
  test("slate under the alert level, warning nearing, error over; the width is capped", () => {
    expect(renderToStaticMarkup(<UsageBar usage={figures(item("100.00"))} currency="SGD" />)).toContain("bg-chart-primary");
    const nearing = renderToStaticMarkup(<UsageBar usage={figures(item("328.00"))} currency="SGD" />);
    expect(nearing).toContain("bg-warning");
    expect(nearing).toContain("width:82%");
    const over = renderToStaticMarkup(<UsageBar usage={figures(item("425.00"))} currency="SGD" />);
    expect(over).toContain("bg-error");
    expect(over).toContain("width:100%");
  });

  test("a meter with its spoken value on a budget's page; hidden inside a row", () => {
    const meter = renderToStaticMarkup(<UsageBar usage={figures(item("328.00"))} currency="SGD" />);
    expect(meter).toContain('role="meter"');
    expect(meter).toContain('aria-valuenow="82"');
    expect(meter).toContain('aria-valuemax="100"');
    expect(meter).toContain(`aria-valuetext="SGD${NBSP}328.00 of SGD${NBSP}400.00, 82%, nearing limit"`);
    expect(renderToStaticMarkup(<UsageBar usage={figures(item("425.00"))} currency="SGD" />)).toContain('aria-valuenow="100"');
    const hidden = renderToStaticMarkup(<UsageBar usage={figures(item("328.00"))} currency="SGD" decorative />);
    expect(hidden).toContain('aria-hidden="true"');
    expect(hidden).not.toContain("meter");
  });

  test("the state is said in words, never colour alone", () => {
    expect(renderToStaticMarkup(<UsageLine usage={figures(item("100.00"))} currency="SGD" />)).not.toMatch(/Nearing|Over budget/);
    expect(renderToStaticMarkup(<UsageLine usage={figures(item("328.00"))} currency="SGD" />)).toContain("Nearing limit");
    expect(renderToStaticMarkup(<UsageLine usage={figures(item("425.00"))} currency="SGD" />)).toContain("Over budget");
  });
});

describe("the Budgets page", () => {
  const free = [{ id: "c2", name: "Dining out" }];

  test("a row links to the budget's page and is named by its figures", () => {
    const html = renderToStaticMarkup(<BudgetRow item={item("328.00")} />);
    expect(html).toContain('href="/budgets/7d444840-9dc0-41c8-8f38-8a7b1e2f4a10"');
    expect(html).toContain(`aria-label="Groceries, SGD${NBSP}328.00 of SGD${NBSP}400.00, 82%, nearing limit"`);
    expect(html).toContain("Nearing limit");
  });

  test("a row with no usable rate says so and has no bar", () => {
    const html = renderToStaticMarkup(<BudgetRow item={{ budget: budget(), usage: { kind: "unavailable" } }} />);
    expect(html).toContain("Not available of SGD");
    expect(html).not.toContain("rounded-full bg-fill");
  });

  function list(props: Partial<Parameters<typeof BudgetListView>[0]> = {}): string {
    const items = props.items ?? [item("328.00")];
    return renderToStaticMarkup(
      <BudgetListView
        items={items}
        total={budgetTotal(items, "SGD")}
        month={budgetMonth("2026-12-24")}
        picker={null}
        anyBudgets={items.length > 0}
        note={null}
        freeCategories={free}
        currency="SGD"
        {...props}
      />,
    );
  }
  const picker = {
    monthOptions: [
      { value: "11", label: "November" },
      { value: "12", label: "December" },
    ],
    yearOptions: [{ value: "2026", label: "2026" }],
    value: "2026-11",
    first: "2026-11",
    last: "2026-12",
  };

  test("the list: the month, Add budget, the total, the rows and the left-out note", () => {
    const html = list({ note: "Leaves out 2 entries with no exchange rate." });
    expect(html).toContain("December 2026 · 7 days left");
    expect(html).toContain("Add budget");
    expect(html).toContain("Groceries");
    expect(html).toContain("Leaves out 2 entries with no exchange rate.");
    expect(html).not.toContain("No budgets yet");
    // No past month yet: no dropdowns.
    expect(html).not.toContain("<select");
    expect(html).not.toContain("This month only");
  });

  test("the total adds the rows up and names what it hides", () => {
    const html = list({ items: [item("425.00"), item("100.00", { id: "b2", category: { id: "c9", name: "Travel" } })] });
    expect(html).toContain("Total budget");
    expect(html).toContain(`>SGD${NBSP}525.00</span> of SGD${NBSP}800.00`);
    expect(html).toContain("1 category is over budget.");
    expect(html).toContain("Counts only categories with a budget.");
    expect(html).toContain('aria-label="Total spent"');
  });

  test("a budget that doesn't repeat says so, in its name too", () => {
    const html = list({ items: [item("10.00", { repeats: false })] });
    expect(html).toContain(">This month only<");
    expect(html).toMatch(/aria-label="Groceries, [^"]*, this month only"/);
  });

  test("a finished month: the dropdowns, no Add, and rows that open its transactions", () => {
    const html = list({ month: budgetMonthOf("2026-11", "2026-12-24"), picker, items: [item("10.00", { repeats: false })] });
    expect(html).toContain('id="budgets-month"');
    expect(html).toContain('id="budgets-month-year"');
    expect(html).toContain('action="/budgets"');
    expect(html).not.toContain("Add budget</button>");
    expect(html).toMatch(/href="\/transactions\?[^"]*from=2026-11-01/);
    expect(html).toMatch(/aria-label="Groceries, [^"]*, view transactions"/);
    expect(html).not.toContain("This month only");
  });

  test("empty states: never any, none this month, none in a finished month", () => {
    const never = list({ items: [] });
    expect(never).toContain("No budgets yet. Set a monthly limit for a spending category.");
    expect(never).toContain("Add budget");
    const now = list({ items: [], anyBudgets: true, picker: { ...picker, value: "2026-12" } });
    expect(now).toContain("No budgets for December 2026.");
    expect(now).toContain("Add budget");
    expect(now).toContain('id="budgets-month"');
    const past = list({ items: [], anyBudgets: true, picker, month: budgetMonthOf("2026-11", "2026-12-24") });
    expect(past).toContain("No budgets for November 2026.");
    expect(past).not.toContain("Add budget</button>");
  });

  test("every category budgeted: Add budget is off and says why", () => {
    const html = list({ freeCategories: [] });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Add budget/);
    expect(html).toContain("Every spending category has a budget.");
  });
});

describe("a budget's page", () => {
  test("the month's figure, the meter, the details and the actions", () => {
    const entry = item("425.00");
    const html = renderToStaticMarkup(
      <BudgetDetailsView
        budget={entry.budget}
        usage={entry.usage}
        alertAt="320.00"
        monthLabel="December 2026"
        ended={false}
        note={null}
        transactionsHref="/transactions?type=expense&amp;category=c1"
        currency="SGD"
      />,
    );
    expect(html).toContain("This month · December 2026");
    expect(html).toContain("Every month");
    expect(html).toContain(`SGD${NBSP}425.00`);
    expect(html).toContain('role="meter"');
    expect(html).toContain("Over budget");
    expect(html).toContain("Monthly limit");
    expect(html).toContain(`80%, at SGD${NBSP}320.00`);
    expect(html).toContain("View transactions");
    expect(html).toContain("Edit");
    expect(html).toContain("Delete");
  });

  test("not available: no figure and no bar", () => {
    const html = renderToStaticMarkup(
      <BudgetDetailsView
        budget={budget()}
        usage={{ kind: "unavailable" }}
        alertAt="320.00"
        monthLabel="December 2026"
        ended={false}
        note="Leaves out 1 entry with no exchange rate."
        transactionsHref="/transactions"
        currency="SGD"
      />,
    );
    expect(html).toContain("Not available");
    expect(html).not.toContain('role="meter"');
    expect(html).toContain("Leaves out 1 entry with no exchange rate.");
  });
});

test("an ended budget: its last month, and nothing to change (unit 6.5)", () => {
  const entry = item("425.00", { repeats: false });
  const html = renderToStaticMarkup(
    <BudgetDetailsView
      budget={entry.budget}
      usage={entry.usage}
      alertAt="320.00"
      monthLabel="November 2026"
      ended
      note={null}
      transactionsHref="/transactions"
      currency="SGD"
    />,
  );
  expect(html).toContain("Ended in November 2026");
  expect(html).toContain('aria-label="Spent in November 2026"');
  expect(html).toContain("View transactions");
  expect(html).not.toMatch(/Edit|Delete|This month/);
});

describe("the budget form", () => {
  test("Category, Monthly limit in the preferred currency, and Alert level", () => {
    const html = renderToStaticMarkup(
      <BudgetForm
        mode="new"
        categories={[
          { id: "c1", name: "Groceries" },
          { id: "c2", name: "Other" },
        ]}
        currency="SGD"
        monthLabel="December 2026"
        initial={{ categoryId: "", amount: "", currency: "SGD", alertPercent: "80", repeats: false }}
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('id="budget-category"');
    expect(html).toContain("Choose a category");
    expect(html.indexOf(">Groceries<")).toBeLessThan(html.indexOf(">Other<"));
    expect(html).toContain("Monthly limit");
    expect(html).toContain("In your preferred currency, SGD.");
    expect(html).not.toContain('id="budget-currency"');
    expect(html).toContain('id="budget-alert-percent"');
    expect(html).toContain("Add budget");
    expect(html).toContain("Repeat every month");
    expect(html).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"/);
    expect(html).toContain("This budget is for December 2026 only.");
  });

  test("the Edit form has its own IDs, and the category is only text", () => {
    const html = renderToStaticMarkup(
      <BudgetForm
        mode="edit"
        id="b1"
        categoryName="Groceries"
        monthLabel="December 2026"
        currency="SGD"
        initial={{ categoryId: "c1", amount: "400.00", currency: "SGD", alertPercent: "80", repeats: true }}
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('id="edit-budget-amount"');
    expect(html).not.toContain("<select");
    expect(html).toContain(">Groceries<");
    expect(html).toMatch(/aria-checked="true"/);
    expect(html).toContain("This limit carries into later months until you change it.");
    expect(html).not.toContain("Choose a category");
    expect(html).toContain("Save changes");
  });
});
