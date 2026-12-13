import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

// The filters call `useRouter` and the status line reads `?done=`; stubs are enough for a server render.
// The actions are never called while rendering.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(app)/transactions/actions", () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
}));
vi.mock("@/app/(app)/transactions/transfers/actions", () => ({
  createTransfer: vi.fn(),
  updateTransfer: vi.fn(),
  deleteTransfer: vi.fn(),
}));
vi.mock("@/app/(app)/transactions/attachments/actions", () => ({
  startReceiptUpload: vi.fn(),
  finishReceiptUpload: vi.fn(),
  removeReceipt: vi.fn(),
}));
vi.mock("@/app/(app)/accounts/actions", () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  setAccountArchived: vi.fn(),
  deleteAccount: vi.fn(),
}));

import { HistoryFilterForm, toDraft } from "@/components/transactions/history-filter-form";
import { historyRangeText, historyResultText } from "@/components/transactions/history-text";
import { TransactionListView } from "@/components/transactions/transaction-list-view";
import type { HistoryRow } from "@/lib/db/history";
import { DATE_ORDER_MESSAGE, EMPTY_FILTERS, type HistoryFilters } from "@/lib/validation/history";

import { CASH, listProps, transactionView } from "./transfer-fixtures";

// The history's filters, result line, empty states and pager (unit 2.6), rendered without data access.
// See context/feature-specs/phase-2/2.6-transaction-history-filters.md, Pages and UI.

const GROCERIES = { id: "a1b2c3d4-0000-4000-8000-000000000001", type: "expense" as const, name: "Groceries" };
const SALARY = { id: "a1b2c3d4-0000-4000-8000-000000000002", type: "income" as const, name: "Salary" };
const WORK = { id: "a1b2c3d4-0000-4000-8000-000000000003", name: "work" };
const ARCHIVED = { id: "a1b2c3d4-0000-4000-8000-000000000004", name: "Old wallet", currency: "PHP", archived: true, deleted: false };
const DELETED = { id: "a1b2c3d4-0000-4000-8000-000000000005", name: "Closed card", currency: "SGD", archived: true, deleted: true };
const filterLists = {
  accounts: [{ ...CASH, currency: "SGD" }, ARCHIVED, DELETED],
  categories: [GROCERIES, SALARY],
  tags: [WORK],
};

const one: HistoryRow[] = [{ kind: "transaction", transaction: transactionView() }];

function render(
  rows: HistoryRow[],
  address: HistoryFilters = EMPTY_FILTERS,
  history: { total?: number; page?: number; pageCount?: number } = {},
): string {
  const filtered = Object.values(address).some((value) => value !== null);
  return renderToStaticMarkup(
    <TransactionListView {...listProps(rows, { address, filtered, filterLists, history })} />,
  );
}

// The fields alone: the Filters sheet's content is portalled, so a server render leaves it out.
function renderForm(address: HistoryFilters = EMPTY_FILTERS): string {
  return renderToStaticMarkup(
    <HistoryFilterForm
      draft={toDraft(address)}
      customChosen={false}
      {...filterLists}
      onDraft={vi.fn()}
      onApply={vi.fn()}
      onCustomChosen={vi.fn()}
      onSearchBlur={vi.fn()}
    />,
  );
}

// The <select> with this ID, up to its closing tag.
function select(html: string, id: string): string {
  const start = html.search(new RegExp(`<select[^>]*id="${id}"`));
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</select>", start));
}

describe("the filter fields", () => {
  test("every field has a visible label and its history-* ID", () => {
    const html = renderForm();
    for (const [id, label] of [
      ["history-search", "Search"],
      ["history-type", "Type"],
      ["history-account", "Account"],
      ["history-date", "Date"],
      ["history-from", "From"],
      ["history-to", "To"],
      ["history-category", "Category"],
      ["history-tag", "Tag"],
    ]) {
      expect(html).toMatch(new RegExp(`<label[^>]*for="${id}"[^>]*>${label}</label>`));
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain('placeholder="Description or note"');
    expect(html).toContain('role="search"');
  });

  test("Account: active accounts, then the Archived and Deleted groups", () => {
    const html = select(renderForm(), "history-account");
    expect(html).toContain(">All accounts<");
    expect(html).toContain(">Cash · SGD<");
    expect(html).toMatch(/<optgroup[^>]*label="Archived"[^>]*>.*Old wallet · PHP.*<\/optgroup>/);
    expect(html).toMatch(/<optgroup[^>]*label="Deleted"[^>]*>.*Closed card · SGD \(deleted\).*<\/optgroup>/);
    expect(html.indexOf("Cash · SGD")).toBeLessThan(html.indexOf("Archived"));
  });

  test("Category: both types grouped with All types, one type's with Expense or Income", () => {
    const all = select(renderForm(), "history-category");
    expect(all).toMatch(/label="Expense"[^>]*>.*Groceries/);
    expect(all).toMatch(/label="Income"[^>]*>.*Salary/);
    const expenses = select(renderForm({ ...EMPTY_FILTERS, type: "expense" }), "history-category");
    expect(expenses).toContain(">Groceries<");
    expect(expenses).not.toContain("Salary");
    expect(expenses).not.toContain("<optgroup");
  });

  test("Transfers disable Category and Tag", () => {
    const html = renderForm({ ...EMPTY_FILTERS, type: "transfer" });
    expect(select(html, "history-category")).toContain(" disabled=\"\"");
    expect(select(html, "history-tag")).toContain(" disabled=\"\"");
    expect(select(renderForm(), "history-tag")).not.toContain(" disabled=\"\"");
    expect(select(renderForm(), "history-tag")).toContain(">work<");
  });

  test("the address's values show in the fields", () => {
    const html = renderForm({
      ...EMPTY_FILTERS,
      search: "coffee",
      type: "expense",
      accountId: ARCHIVED.id,
      categoryId: GROCERIES.id,
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(html).toMatch(/id="history-search"[^>]*value="coffee"/);
    expect(html).toMatch(/id="history-from"[^>]*value="2026-11-01"/);
    expect(html).toMatch(/id="history-to"[^>]*value="2026-11-30"/);
    expect(select(html, "history-account")).toMatch(new RegExp(`value="${ARCHIVED.id}" selected`));
    expect(select(html, "history-category")).toMatch(new RegExp(`value="${GROCERIES.id}" selected`));
    // On the server the Date select can't know today, so a range reads Custom range until the browser's day.
    expect(select(html, "history-date")).toMatch(/value="custom" selected/);
    expect(select(renderForm(), "history-date")).toMatch(/value="all" selected/);
  });

  test("From after To shows To's message", () => {
    const html = renderForm({ ...EMPTY_FILTERS, from: "2026-12-01", to: "2026-11-01" });
    expect(html).toContain(DATE_ORDER_MESSAGE);
    expect(html).toMatch(/id="history-to"[^>]*aria-invalid="true"/);
    expect(renderForm({ ...EMPTY_FILTERS, from: "2026-11-01", to: "2026-12-01" })).not.toContain(DATE_ORDER_MESSAGE);
  });
});

describe("the Filters button", () => {
  test("after the result line, at every width; opens a dialog, closed at first", () => {
    const html = render(one);
    const button = /<button[^>]*aria-haspopup="dialog"[^>]*aria-expanded="false"[^>]*>(?:(?!<\/button>).)*Filters<\/button>/.exec(html);
    expect(button).not.toBeNull();
    expect(button?.[0]).not.toContain("md:hidden");
    expect(html.indexOf("1 transaction or transfer")).toBeLessThan(html.indexOf(button?.[0] ?? ""));
    expect(html).not.toContain("history-search");
  });

  test("counts the active filters", () => {
    const html = render(one, { ...EMPTY_FILTERS, type: "expense", from: "2026-11-01", to: "2026-11-30" });
    expect(html).toContain('Filters · 2<span class="sr-only"> active</span></button>');
  });
});

describe("the result line and empty states", () => {
  test("the wording", () => {
    expect(historyResultText(312, false)).toBe("312 transactions and transfers");
    expect(historyResultText(1, false)).toBe("1 transaction or transfer");
    expect(historyResultText(12, true)).toBe("12 match your filters");
    expect(historyResultText(1, true)).toBe("1 matches your filters");
    expect(historyResultText(1234, false)).toBe("1,234 transactions and transfers");
  });

  test("a polite live line, with Clear filters only when filtered", () => {
    expect(render(one)).toMatch(/aria-live="polite"[^>]*>1 transaction or transfer</);
    expect(render(one)).not.toContain("Clear filters");
    const html = render(one, { ...EMPTY_FILTERS, search: "x" });
    expect(html).toContain(">1 matches your filters<");
    expect(html).toMatch(/<button[^>]*>Clear filters<\/button>/);
  });

  test("no entries at all: No transactions yet, with no filters", () => {
    const html = render([]);
    expect(html).toContain("No transactions yet.");
    expect(html).not.toContain('aria-haspopup="dialog"');
  });

  test("filters that match nothing: the message and Clear filters, in the card", () => {
    const html = render([], { ...EMPTY_FILTERS, search: "nothing" });
    expect(html).toContain("No transactions match these filters.");
    expect(html).toMatch(/<a[^>]*href="\/transactions"[^>]*>Clear filters<\/a>/);
    expect(html).not.toContain("No transactions yet.");
    expect(html).toContain('Filters · 1<span class="sr-only"> active</span></button>');
  });

  test("the rows' card dims while a change loads (not busy at rest)", () => {
    expect(render(one)).toContain('aria-busy="false"');
  });
});

describe("the pager", () => {
  test("hidden with one page", () => {
    expect(render(one)).not.toContain('aria-label="Pages"');
  });

  test("page 2 of 3: both links, keeping the filters, and the range", () => {
    const html = render(one, { ...EMPTY_FILTERS, type: "expense" }, { total: 120, page: 2, pageCount: 3 });
    expect(html).toContain('<nav aria-label="Pages"');
    expect(html).toContain('href="/transactions?type=expense"');
    expect(html).toContain('href="/transactions?type=expense&amp;page=3"');
    expect(html).toContain(historyRangeText(2, 50, 1, 120));
  });

  test("the first and last pages disable the missing end", () => {
    const first = render(one, EMPTY_FILTERS, { total: 120, page: 1, pageCount: 3 });
    expect(first).toMatch(/<button type="button" disabled=""[^>]*>.*?Previous/);
    expect(first).toContain('href="/transactions?page=2"');
    const last = render(one, EMPTY_FILTERS, { total: 120, page: 3, pageCount: 3 });
    expect(last).toMatch(/<button type="button" disabled=""[^>]*>.*?Next/);
    expect(last).toContain('href="/transactions?page=2"');
  });

  test("the range text", () => {
    expect(historyRangeText(1, 50, 50, 312)).toBe("Showing 1–50 of 312");
    expect(historyRangeText(2, 50, 50, 312)).toBe("Showing 51–100 of 312");
    expect(historyRangeText(7, 50, 12, 312)).toBe("Showing 301–312 of 312");
    expect(historyRangeText(21, 50, 50, 1234)).toBe("Showing 1,001–1,050 of 1,234");
  });
});
