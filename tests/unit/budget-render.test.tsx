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
  remainingText,
} from "@/components/budgets/budget-text";
import { UsageBar, UsageLine } from "@/components/budgets/usage-bar";
import { currencyDescription } from "@/components/profile/profile-form";
import type { BudgetUsageItem } from "@/lib/budgets/build";
import { budgetMonth, budgetUsage } from "@/lib/budgets/usage";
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
      "Groceries no longer has a monthly limit. Your transactions don't change. This can't be undone.",
    );
  });

  test("the month line", () => {
    expect(monthLine(budgetMonth("2026-12-24"))).toBe("December 2026 · 7 days left");
    expect(monthLine(budgetMonth("2026-12-30"))).toBe("December 2026 · 1 day left");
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

  test("the list: the month, Add budget, the rows and the left-out note", () => {
    const html = renderToStaticMarkup(
      <BudgetListView
        items={[item("328.00")]}
        monthText="December 2026 · 7 days left"
        note="Leaves out 2 entries with no exchange rate."
        freeCategories={free}
        currency="SGD"
      />,
    );
    expect(html).toContain("December 2026 · 7 days left");
    expect(html).toContain("Add budget");
    expect(html).toContain("Groceries");
    expect(html).toContain("Leaves out 2 entries with no exchange rate.");
    expect(html).not.toContain("No budgets yet");
  });

  test("empty state", () => {
    const html = renderToStaticMarkup(
      <BudgetListView items={[]} monthText="December 2026 · 7 days left" note={null} freeCategories={free} currency="SGD" />,
    );
    expect(html).toContain("No budgets yet. Set a monthly limit for a spending category.");
    expect(html).toContain("Add budget");
  });

  test("every category budgeted: Add budget is off and says why", () => {
    const html = renderToStaticMarkup(
      <BudgetListView items={[item("10.00")]} monthText="December 2026" note={null} freeCategories={[]} currency="SGD" />,
    );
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
        note={null}
        transactionsHref="/transactions?type=expense&amp;category=c1"
        categories={[{ id: "c1", name: "Groceries" }]}
        currency="SGD"
      />,
    );
    expect(html).toContain("This month · December 2026");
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
        note="Leaves out 1 entry with no exchange rate."
        transactionsHref="/transactions"
        categories={[]}
        currency="SGD"
      />,
    );
    expect(html).toContain("Not available");
    expect(html).not.toContain('role="meter"');
    expect(html).toContain("Leaves out 1 entry with no exchange rate.");
  });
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
        initial={{ categoryId: "", amount: "", currency: "SGD", alertPercent: "80" }}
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
  });

  test("the Edit form has its own IDs and no empty choice", () => {
    const html = renderToStaticMarkup(
      <BudgetForm
        mode="edit"
        id="b1"
        categories={[{ id: "c1", name: "Groceries" }]}
        currency="SGD"
        initial={{ categoryId: "c1", amount: "400.00", currency: "SGD", alertPercent: "80" }}
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('id="edit-budget-category"');
    expect(html).not.toContain("Choose a category");
    expect(html).toContain("Save changes");
  });
});
