import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

// The status line reads `?done=` with `useSearchParams` and the transaction page's view calls
// `useRouter`; stubs are enough for a server render. The actions are never called while rendering.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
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
vi.mock("@/app/(app)/accounts/actions", () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  setAccountArchived: vi.fn(),
  deleteAccount: vi.fn(),
}));

import { signedAmount } from "@/components/transactions/amount-text";
import { STATUS_HIDE_MS, StatusToast } from "@/components/status/status-message";
import { DONE_MESSAGES } from "@/components/transactions/add-transaction";
import { TransactionDetailsView } from "@/components/transactions/transaction-details-view";
import { TransactionForm } from "@/components/transactions/transaction-form";
import { TransactionListView } from "@/components/transactions/transaction-list-view";
import type { TransactionView } from "@/lib/db/transactions";
import { formatCalendarDate } from "@/lib/dates";

// The Transactions list (unit 2.2), rendered without data access. See
// context/feature-specs/2.2-transaction-create-edit-delete.md, Pages and UI.

const NBSP = " ";

const expense: TransactionView = {
  id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10",
  type: "expense",
  amount: "45.00",
  currency: "SGD",
  occurredOn: "2026-11-27",
  description: "Groceries",
  category: null,
  tags: [],
  account: { id: "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c", name: "Cash", archived: false, deleted: false },
  transferId: null,
  createdAt: "2026-11-27T10:00:00.000Z",
};

const income: TransactionView = {
  id: "0c1e9c55-7a0d-4f7f-b5a5-8f51d6f1e0a2",
  type: "income",
  amount: "150000",
  currency: "JPY",
  occurredOn: "2026-11-02",
  description: "Freelance fee",
  category: null,
  tags: [],
  account: { id: "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d", name: "Bank (JPY)", archived: false, deleted: false },
  transferId: null,
  createdAt: "2026-11-02T10:00:00.000Z",
};

function render(items: TransactionView[], hasMore = false): string {
  const lists = { categories: [], tagSuggestions: [], accounts: [], preferredCurrency: "SGD" as const };
  const rows = items.map((transaction) => ({ kind: "transaction" as const, transaction }));
  return renderToStaticMarkup(<TransactionListView rows={rows} hasMore={hasMore} lists={lists} />);
}

describe("signedAmount", () => {
  test("an expense has a minus sign, an income a plus sign", () => {
    expect(signedAmount(expense)).toBe(`-SGD${NBSP}45.00`);
    expect(signedAmount(income)).toBe("+¥150,000");
    expect(signedAmount({ type: "income", amount: "2500.00", currency: "USD" })).toBe("+$2,500.00");
  });

  test("a code no longer in the list shows the code and the stored digits", () => {
    expect(signedAmount({ type: "expense", amount: "12.00", currency: "BGN" })).toBe("-BGN 12.00");
  });
});

describe("formatCalendarDate", () => {
  test("prints the day itself, in the Settings format", () => {
    expect(formatCalendarDate("2026-11-27")).toBe("27 Nov 2026");
    expect(formatCalendarDate("2026-01-01")).toBe("1 Jan 2026");
  });
});

describe("TransactionListView", () => {
  test("each row links to the transaction's page with the description, date, type and signed amount", () => {
    const html = render([expense, income]);
    expect(html).toContain(`href="/transactions/${expense.id}"`);
    expect(html).toContain(`href="/transactions/${income.id}"`);
    expect(html).not.toContain("/edit");
    expect(html).toContain("Groceries");
    expect(html).toContain("27 Nov 2026 · Expense · Cash");
    expect(html).toContain("2 Nov 2026 · Income · Bank (JPY)");
    expect(html).toContain(`-SGD${NBSP}45.00`);
    expect(html).toContain("+¥150,000");
    expect(html).toContain("tabular-nums");
  });

  test("each row's accessible name says what it is", () => {
    const html = render([expense]);
    expect(html).toContain(`aria-label="Groceries, expense, Cash, -SGD${NBSP}45.00, 27 Nov 2026"`);
  });

  test("a row shows its category in the muted line and its accessible name (unit 2.3)", () => {
    const html = render([{ ...expense, category: { id: "c1", name: "Dining out" }, tags: ["secret-tag"] }]);
    expect(html).toContain("27 Nov 2026 · Expense · Dining out · Cash");
    expect(html).toContain(`aria-label="Groceries, expense, Dining out, Cash, -SGD${NBSP}45.00, 27 Nov 2026"`);
    // Tags show on the transaction's page, not on the list (Question F).
    expect(html).not.toContain("secret-tag");
  });

  test("a row without a category goes straight from the type to the account (unit 2.4)", () => {
    const html = render([expense]);
    expect(html).toContain("Expense · Cash<");
  });

  test("a row on an archived account still shows the account's name", () => {
    const html = render([{ ...expense, account: { ...expense.account, name: "Old wallet", archived: true } }]);
    expect(html).toContain("27 Nov 2026 · Expense · Old wallet");
  });

  test("a row on a deleted account marks it (unit 2.5, F1)", () => {
    const html = render([{ ...expense, account: { ...expense.account, name: "Old wallet", deleted: true } }]);
    expect(html).toContain("27 Nov 2026 · Expense · Old wallet (deleted)");
  });

  test("keeps the order it is given (newest first, from the data layer)", () => {
    const html = render([expense, income]);
    expect(html.indexOf("Groceries")).toBeLessThan(html.indexOf("Freelance fee"));
  });

  test("offers Add transaction once, as a button that opens the dialog, not a page link", () => {
    const html = render([expense]);
    expect(html.match(/>Add transaction<\/button>/g)).toHaveLength(1);
    expect(html).not.toContain("/transactions/new");
    // The dialog is closed until the button is pressed.
    expect(html).not.toContain('role="dialog"');
  });

  test("the empty state is one sentence and one action", () => {
    const html = render([]);
    expect(html).toContain("No transactions yet.");
    expect(html.match(/>Add transaction<\/button>/g)).toHaveLength(1);
    expect(html).not.toContain("<ul");
  });

  test("notes the limit only when more transactions exist", () => {
    expect(render([expense], true)).toContain("Showing your 50 most recent transactions and transfers.");
    expect(render([expense], false)).not.toContain("most recent transactions");
  });

  test("always renders the status pop-up's polite live region, empty until a change is reported", () => {
    for (const html of [render([]), render([expense])]) {
      expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*><\/p>/);
    }
  });
});

describe("the list's status messages", () => {
  test("adding and deleting have a message; editing reports on the transaction's page instead", () => {
    // Adding reports in the list's own dialog (owner's UI change of 2026-11-30), so only deleting uses `?done=`.
    expect(DONE_MESSAGES).toEqual({ deleted: "Transaction deleted.", "transfer-deleted": "Transfer deleted." });
  });
});

describe("TransactionDetailsView (owner's UI change of 2026-11-29)", () => {
  function details(transaction: TransactionView): string {
    return renderToStaticMarkup(
      <TransactionDetailsView
        transaction={transaction}
        categories={[]}
        tagSuggestions={[]}
        accounts={[]}
        preferredCurrency="SGD"
      />,
    );
  }

  test("shows the signed amount and the details, with Edit and Delete", () => {
    const html = details({ ...expense, category: { id: "c1", name: "Dining out" }, tags: ["lunch", "work"] });
    expect(html).toContain(`-SGD${NBSP}45.00`);
    expect(html).toContain(">Expense<");
    expect(html).toContain(">27 Nov 2026<");
    expect(html).toContain(">Dining out<");
    expect(html).toContain(">lunch<");
    expect(html).toContain(">work<");
    expect(html).toMatch(/>Edit<\/button>/);
    expect(html).toMatch(/>Delete<\/button>/);
    expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*><\/p>/);
  });

  test("links the account to its page and marks an archived one", () => {
    expect(details(expense)).toContain(`href="/accounts/${expense.account.id}"`);
    const archived = details({ ...expense, account: { ...expense.account, archived: true } });
    expect(archived).toContain("(archived)");
  });

  test("says None for a missing category and no tags", () => {
    expect(details(expense).match(/>None</g)).toHaveLength(2);
  });

  test("keeps the edit form closed until Edit is pressed", () => {
    expect(details(expense)).not.toContain("Save changes");
  });

  test("a deleted account is plain text with (deleted), not a link (unit 2.5, F1)", () => {
    const html = details({ ...expense, account: { ...expense.account, deleted: true } });
    expect(html).not.toContain(`href="/accounts/${expense.account.id}"`);
    expect(html).toContain("(deleted)");
  });

  test("a transfer's fee has no Edit or Delete, and links to its transfer (unit 2.5, C2)", () => {
    const transferId = "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a";
    const html = details({ ...expense, description: "Transfer fee", amount: "1.00", transferId });
    expect(html).not.toMatch(/>Edit<\/button>/);
    expect(html).not.toMatch(/>Delete<\/button>/);
    expect(html).toContain("This fee belongs to a transfer.");
    expect(html).toContain(`href="/transactions/transfers/${transferId}"`);
    expect(html).toContain(">View transfer<");
  });
});

describe("TransactionForm's IDs", () => {
  // The Add transaction page can stay in the document, hidden, while the Edit dialog is open (Cache
  // Components), and a label finds the first element with its ID, so the two forms never share one.
  const lists = { categories: [], tagSuggestions: [], accounts: [], preferredCurrency: "SGD" as const };
  const initial = {
    type: "expense" as const,
    amount: "45.00",
    currency: "SGD" as const,
    occurredOn: "2026-11-27",
    description: "Groceries",
    accountId: "",
    categoryId: "",
    tags: [],
  };

  test("the Edit dialog's form uses its own prefix", () => {
    const html = renderToStaticMarkup(
      <TransactionForm mode="edit" id={expense.id} initial={initial} onSaved={() => {}} onCancel={() => {}} {...lists} />,
    );
    for (const field of ["account", "amount", "date", "category", "description", "tags"]) {
      expect(html).toContain(`id="edit-transaction-${field}"`);
    }
    expect(html).not.toMatch(/id="transaction-/);
  });

  test("the Add dialog's form keeps the original IDs", () => {
    const html = renderToStaticMarkup(
      <TransactionForm mode="new" initial={initial} onSaved={() => {}} onCancel={() => {}} {...lists} />,
    );
    expect(html).toContain('id="transaction-amount"');
    expect(html).not.toContain('id="edit-transaction-');
  });
});

describe("StatusToast (owner's UI change of 2026-11-30)", () => {
  function toast(message: string | null): string {
    return renderToStaticMarkup(<StatusToast message={message} onDismiss={() => {}} />);
  }

  test("pops up in the lower right from sm, across the bottom on phones", () => {
    const html = toast("Changes saved.");
    expect(html).toContain("fixed");
    expect(html).toContain("sm:right-6");
    expect(html).toContain("sm:bottom-6");
    expect(html).toContain("bottom-[max(1rem,env(safe-area-inset-bottom))]");
  });

  test("shows the message in the polite live region, with a named Dismiss button", () => {
    const html = toast("Changes saved.");
    expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*>Changes saved\.<\/p>/);
    expect(html).toContain('aria-label="Dismiss message"');
    expect(html).toContain("motion-reduce:animate-none");
  });

  test("keeps an empty live region and no box or button between messages", () => {
    const html = toast(null);
    expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*><\/p>/);
    expect(html).not.toContain("Dismiss message");
    expect(html).not.toContain("border-line");
  });

  test("hides after 6 seconds", () => {
    expect(STATUS_HIDE_MS).toBe(6_000);
  });
});

describe("TransactionForm's buttons", () => {
  const lists = { categories: [], tagSuggestions: [], accounts: [], preferredCurrency: "SGD" as const };
  const initial = {
    type: "expense" as const,
    amount: "",
    currency: "SGD" as const,
    occurredOn: "",
    description: "",
    accountId: "",
    categoryId: "",
    tags: [],
  };

  test("both dialogs end with Cancel, then the primary button, and no page link", () => {
    const add = renderToStaticMarkup(
      <TransactionForm mode="new" initial={initial} onSaved={() => {}} onCancel={() => {}} {...lists} />,
    );
    expect(add.indexOf(">Cancel</button>")).toBeGreaterThan(-1);
    expect(add.indexOf(">Cancel</button>")).toBeLessThan(add.indexOf(">Add transaction</button>"));
    expect(add).not.toContain("<a ");
  });
});
