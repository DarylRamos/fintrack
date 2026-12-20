import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

import { AccountsTotal } from "@/components/accounts/accounts-total";
import { AccountsView } from "@/components/accounts/accounts-view";
import {
  balanceTotalNote,
  convertedLine,
  historyTotalsNote,
  NO_RATE_FOR_DATE,
  signedMoney,
} from "@/components/money/conversion-text";
import { ConvertedAmount } from "@/components/money/converted-amount";
import { HistoryTotals } from "@/components/transactions/history-totals";
import type { AccountView } from "@/lib/db/accounts";

// Unit 3.3: the wording and markup of converted figures. Render tests use react-dom/server in Vitest's node
// environment (code-standards.md). See context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md, Where
// converted figures show.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/accounts",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/app/(app)/accounts/actions", () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  setAccountArchived: vi.fn(),
  deleteAccount: vi.fn(),
}));

const NBSP = "\u00a0";

describe("conversion wording", () => {
  test("a converted amount carries its entry's sign; zero carries none", () => {
    expect(signedMoney("45.20", "SGD", "expense")).toBe(`-SGD${NBSP}45.20`);
    expect(signedMoney("45.20", "SGD", "income")).toBe(`+SGD${NBSP}45.20`);
    expect(signedMoney("-12.00", "SGD", "balance")).toBe(`-SGD${NBSP}12.00`);
    expect(signedMoney("0.00", "USD", "expense")).toBe("$0.00");
  });

  test("the converted line: amount and rate date, a message, or nothing", () => {
    expect(convertedLine({ kind: "converted", amount: "1234.50", rateDate: "2026-12-08" }, "SGD", "balance", "x")).toEqual({
      amount: `SGD${NBSP}1,234.50`,
      rate: "ECB rate of 8 Dec 2026",
    });
    expect(convertedLine({ kind: "missing" }, "SGD", "expense", NO_RATE_FOR_DATE)).toEqual({ missing: NO_RATE_FOR_DATE });
    expect(convertedLine({ kind: "same" }, "SGD", "expense", NO_RATE_FOR_DATE)).toBeNull();
  });

  test("the Accounts total's note", () => {
    expect(balanceTotalNote({ kind: "total", amount: "1.00", currency: "SGD", rateDate: "2026-12-08" })).toBe(
      "In SGD at ECB rates as of 8 Dec 2026",
    );
    expect(balanceTotalNote({ kind: "total", amount: "1.00", currency: "SGD", rateDate: null })).toBe("In SGD");
    expect(balanceTotalNote({ kind: "missing", currency: "SGD", missing: ["PHP"], since: "2026-11-20" })).toBe(
      "Can't show a total: no exchange rate for PHP since 20 Nov 2026.",
    );
    expect(balanceTotalNote({ kind: "missing", currency: "SGD", missing: ["CHF"], since: null })).toBe(
      "Can't show a total: no recent exchange rate for CHF.",
    );
    expect(balanceTotalNote({ kind: "missing", currency: "SGD", missing: ["CHF", "JPY", "PHP"], since: null })).toBe(
      "Can't show a total: no recent exchange rate for CHF, JPY and PHP.",
    );
  });

  test("the history totals' note", () => {
    const base = { currency: "SGD" as const, income: "1.00", expenses: "1.00", leftOutIncome: 0, leftOutExpenses: 0 };
    expect(historyTotalsNote({ ...base, rateDates: { first: "2025-01-02", last: "2026-12-08" }, leftOut: 0 })).toBe(
      "In SGD at each entry's ECB rate, 2 Jan 2025 to 8 Dec 2026",
    );
    expect(historyTotalsNote({ ...base, rateDates: { first: "2026-12-08", last: "2026-12-08" }, leftOut: 0 })).toBe(
      "In SGD at the ECB rate of 8 Dec 2026",
    );
    expect(historyTotalsNote({ ...base, rateDates: { first: "2026-12-08", last: "2026-12-08" }, leftOut: 3 })).toBe(
      "In SGD at the ECB rate of 8 Dec 2026. Leaves out 3 entries with no exchange rate.",
    );
    expect(historyTotalsNote({ ...base, rateDates: null, leftOut: 1 })).toBe("Leaves out 1 entry with no exchange rate.");
    expect(historyTotalsNote({ ...base, rateDates: null, leftOut: 0 })).toBeNull();
  });
});

describe("ConvertedAmount", () => {
  test("reads '≈' as 'About' and shows the rate date", () => {
    const html = renderToStaticMarkup(
      <ConvertedAmount
        figure={{ kind: "converted", amount: "45.20", rateDate: "2026-12-04" }}
        currency="SGD"
        sign="expense"
        missingText={NO_RATE_FOR_DATE}
      />,
    );
    expect(html).toContain('<span aria-hidden="true">≈ </span><span class="sr-only">About </span>');
    expect(html).toContain(`-SGD${NBSP}45.20`);
    expect(html).toContain("ECB rate of 4 Dec 2026");
    expect(html).toContain("tabular-nums");
  });

  test("says so with no rate, and shows nothing for the same currency", () => {
    const missing = renderToStaticMarkup(
      <ConvertedAmount figure={{ kind: "missing" }} currency="SGD" sign="expense" missingText={NO_RATE_FOR_DATE} />,
    );
    expect(missing).toContain("No exchange rate for this date.");
    expect(
      renderToStaticMarkup(<ConvertedAmount figure={{ kind: "same" }} currency="SGD" sign="expense" missingText="x" />),
    ).toBe("");
  });
});

describe("AccountsTotal", () => {
  test("the figure, its label and the rate line", () => {
    const html = renderToStaticMarkup(
      <AccountsTotal total={{ kind: "total", amount: "-151.90", currency: "SGD", rateDate: "2026-12-09" }} />,
    );
    expect(html).toContain(">Total of active accounts</h2>");
    expect(html).toContain(`-SGD${NBSP}151.90`);
    expect(html).toContain("In SGD at ECB rates as of 9 Dec 2026");
  });

  test("no figure when a rate is missing", () => {
    const html = renderToStaticMarkup(
      <AccountsTotal total={{ kind: "missing", currency: "SGD", missing: ["PHP"], since: "2026-11-20" }} />,
    );
    expect(html).toContain("Can&#x27;t show a total: no exchange rate for PHP since 20 Nov 2026.");
    expect(html).not.toContain("text-2xl");
  });
});

describe("AccountsView's total (Question F: active accounts only)", () => {
  const account: AccountView = {
    id: "0b7c2d9e-6f1a-4c3b-9d2e-5a8f7e6d4c3b",
    name: "Wallet",
    kind: "cash",
    currency: "SGD",
    openingBalance: "0.00",
    balance: "10.00",
    archived: false,
    transactionCount: 0,
    transferCount: 0,
  };
  const total = { kind: "total" as const, amount: "10.00", currency: "SGD" as const, rateDate: null };

  test("shows the card above the active accounts", () => {
    const html = renderToStaticMarkup(<AccountsView accounts={[account]} preferredCurrency="SGD" total={total} />);
    expect(html.indexOf("Total of active accounts")).toBeGreaterThan(-1);
    expect(html.indexOf("Total of active accounts")).toBeLessThan(html.indexOf("Your accounts"));
  });

  test("no card with only archived accounts", () => {
    const html = renderToStaticMarkup(
      <AccountsView accounts={[{ ...account, archived: true }]} preferredCurrency="SGD" total={total} />,
    );
    expect(html).not.toContain("Total of active accounts");
  });
});

describe("HistoryTotals", () => {
  test("income and expenses as a definition list, with the note", () => {
    const html = renderToStaticMarkup(
      <HistoryTotals
        totals={{
          currency: "SGD",
          income: "4210.00",
          expenses: "3118.45",
          rateDates: { first: "2025-01-02", last: "2026-12-08" },
          leftOut: 0,
          leftOutIncome: 0,
          leftOutExpenses: 0,
        }}
      />,
    );
    expect(html).toContain("<dt");
    expect(html).toContain(`>Income</dt><dd class="font-medium text-ink tabular-nums">SGD${NBSP}4,210.00</dd>`);
    expect(html).toContain(`>Expenses</dt><dd class="font-medium text-ink tabular-nums">SGD${NBSP}3,118.45</dd>`);
    expect(html).toContain("In SGD at each entry&#x27;s ECB rate, 2 Jan 2025 to 8 Dec 2026");
  });

  test("only the matched type, and only the count when nothing had a rate", () => {
    const expenses = renderToStaticMarkup(
      <HistoryTotals totals={{ currency: "SGD", income: null, expenses: "1.00", rateDates: null, leftOut: 0, leftOutIncome: 0, leftOutExpenses: 0 }} />,
    );
    expect(expenses).toContain("Expenses");
    expect(expenses).not.toContain("Income");
    const none = renderToStaticMarkup(
      <HistoryTotals totals={{ currency: "SGD", income: null, expenses: null, rateDates: null, leftOut: 2, leftOutIncome: 2, leftOutExpenses: 0 }} />,
    );
    expect(none).not.toContain("<dl");
    expect(none).toContain("Leaves out 2 entries with no exchange rate.");
  });
});
