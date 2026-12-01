import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

// The pages call `useRouter` and read `?done=`; stubs are enough for a server render. The actions are
// never called while rendering.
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

import { TransactionListView } from "@/components/transactions/transaction-list-view";
import { TypeControl } from "@/components/transactions/type-control";
import { TransferDetailsView } from "@/components/transfers/transfer-details-view";
import { TransferForm } from "@/components/transfers/transfer-form";
import { mergeRecent } from "@/lib/activity/recent";
import type { TransferView } from "@/lib/db/transfers";

import { BANK, CASH, transactionView, transferView } from "./transfer-fixtures";

// The Transactions list with transfers, the transfer's page, the three tabs and the transfer form (unit
// 2.5), rendered without data access. See context/feature-specs/2.5-transfers.md, Pages and UI.

const NBSP = " ";
const lists = { categories: [], tagSuggestions: [], accounts: [], preferredCurrency: "SGD" as const };

function list(transfers: TransferView[]): string {
  const { rows, hasMore } = mergeRecent({ items: [], hasMore: false }, { items: transfers, hasMore: false }, 50);
  return renderToStaticMarkup(<TransactionListView rows={rows} hasMore={hasMore} lists={lists} />);
}

function page(transfer: TransferView): string {
  return renderToStaticMarkup(<TransferDetailsView transfer={transfer} accounts={[]} preferredCurrency="SGD" />);
}

describe("the Transactions list with transfers (owner's answer G)", () => {
  test("a transfer is two rows, both linking to its page", () => {
    const transfer = transferView({ note: "Top-up" });
    const html = list([transfer]);
    expect(html.match(new RegExp(`href="/transactions/transfers/${transfer.id}"`, "g"))).toHaveLength(2);
    expect(html).toContain(">Sent to BDO debit<");
    expect(html).toContain(">Received from Cash<");
    expect(html).toContain("27 Nov 2026 · Transfer · Cash · Top-up");
    expect(html).toContain("27 Nov 2026 · Transfer · BDO debit · Top-up");
    expect(html).toContain(`-SGD${NBSP}100.00`);
    expect(html).toContain(`+SGD${NBSP}100.00`);
    expect(html.indexOf("Sent to")).toBeLessThan(html.indexOf("Received from"));
    expect(html).toContain(`aria-label="Sent to BDO debit, transfer, Cash, -SGD${NBSP}100.00, 27 Nov 2026, Top-up"`);
  });

  test("the received row is in its own currency", () => {
    const html = list([transferView({ received: { account: BANK, amount: "4180.00", currency: "PHP" } })]);
    expect(html).toContain("+₱4,180.00");
  });

  test("a side deleted with its account's history has no row; the other names 'a deleted account'", () => {
    const html = list([transferView({ received: { account: null, amount: "100.00", currency: "SGD" } })]);
    expect(html).toContain(">Sent to a deleted account<");
    expect(html).not.toContain("Received from");
  });

  test("a fee is its own expense row", () => {
    const fee = transactionView({ description: "Transfer fee", amount: "1.00", transferId: transferView().id });
    const { rows } = mergeRecent({ items: [fee], hasMore: false }, { items: [], hasMore: false }, 50);
    const html = renderToStaticMarkup(<TransactionListView rows={rows} hasMore={false} lists={lists} />);
    expect(html).toContain(`href="/transactions/${fee.id}"`);
    expect(html).toContain(">Transfer fee<");
    expect(html).toContain(`-SGD${NBSP}1.00`);
  });
});

describe("the transfer's page", () => {
  test("shows the amount with no sign, From and To linked, the fee linked, the date and the note", () => {
    const transfer = transferView({
      fee: { transactionId: "0c1e9c55-7a0d-4f7f-b5a5-8f51d6f1e0a2", amount: "0.50" },
      note: "Top-up",
    });
    const html = page(transfer);
    expect(html).toContain(`>SGD${NBSP}100.00<`);
    expect(html).not.toContain(`-SGD${NBSP}100.00`);
    expect(html).toContain(`href="/accounts/${CASH.id}"`);
    expect(html).toContain(`href="/accounts/${BANK.id}"`);
    expect(html).toContain(`href="/transactions/${transfer.fee!.transactionId}"`);
    expect(html).toContain(">27 Nov 2026<");
    expect(html).toContain(">Top-up<");
    expect(html).not.toContain("Amount received");
    expect(html).toMatch(/>Edit<\/button>/);
    expect(html).toMatch(/>Delete<\/button>/);
  });

  test("across currencies it shows Amount received; no fee or note reads None", () => {
    const html = page(transferView({ received: { account: BANK, amount: "11250", currency: "JPY" } }));
    expect(html).toContain("Amount received");
    expect(html).toContain("¥11,250");
    expect(html.match(/>None</g)).toHaveLength(2);
  });

  test("an archived account is marked; a deleted one is plain text; a missing side reads Deleted account, with no Edit", () => {
    const archived = page(transferView({ sent: { account: { ...CASH, archived: true }, amount: "100.00", currency: "SGD" } }));
    expect(archived).toContain("(archived)");

    const deleted = page(transferView({ sent: { account: { ...CASH, deleted: true }, amount: "100.00", currency: "SGD" } }));
    expect(deleted).not.toContain(`href="/accounts/${CASH.id}"`);
    expect(deleted).toContain("Cash (deleted)");
    expect(deleted).toMatch(/>Edit<\/button>/);

    const missing = page(transferView({ received: { account: null, amount: "100.00", currency: "SGD" } }));
    expect(missing).toContain("Deleted account");
    expect(missing).not.toMatch(/>Edit<\/button>/);
    expect(missing).toMatch(/>Delete<\/button>/);
  });
});

describe("the Add dialog's three tabs and the transfer form (Question A)", () => {
  test("the tabs are Expense, Income and Transfer; Edit keeps two", () => {
    const tabs = renderToStaticMarkup(<TypeControl value="transfer" onValueChange={() => {}} idPrefix="add-entry" />);
    expect([...tabs.matchAll(/<span[^>]*>(Expense|Income|Transfer)<\/span>/g)].map((m) => m[1])).toEqual([
      "Expense",
      "Income",
      "Transfer",
    ]);
    expect(tabs).toMatch(/<input(?=[^>]*value="transfer")(?=[^>]*checked="")[^>]*>/);
    expect(tabs).toContain("grid-cols-3");

    const registration = { name: "type", onChange: async () => {}, onBlur: async () => {}, ref: () => {} };
    const two = renderToStaticMarkup(<TypeControl registration={registration} />);
    expect(two).not.toContain(">Transfer<");
    expect(two).toContain("grid-cols-2");
  });

  const initial = {
    fromAccountId: "",
    toAccountId: "",
    fromCurrency: "SGD" as const,
    toCurrency: "SGD" as const,
    amount: "",
    toAmount: "",
    fee: "",
    occurredOn: "2026-11-27",
    note: "",
  };
  const accounts = [
    { ...CASH, currency: "SGD" },
    { ...BANK, currency: "SGD" },
  ];

  test("the Add form has From, To, Amount, Fee, Date and Note under transfer-* IDs, and Add transfer", () => {
    const html = renderToStaticMarkup(
      <TransferForm mode="new" initial={initial} accounts={accounts} preferredCurrency="SGD" onSaved={() => {}} onCancel={() => {}} />,
    );
    for (const field of ["from", "to", "amount", "fee", "date", "note"]) {
      expect(html).toContain(`id="transfer-${field}"`);
    }
    // Amount received only shows across currencies.
    expect(html).not.toContain("transfer-to-amount");
    expect(html).toContain(">Add transfer</button>");
    expect(html).toContain("Such as Credit card payment");
    expect(html).not.toMatch(/id="edit-transfer-/);
  });

  test("the Edit form uses its own prefix, asks for Amount received across currencies, and starts disabled", () => {
    const html = renderToStaticMarkup(
      <TransferForm
        mode="edit"
        id="7d444840-9dc0-41c8-8f38-8a7b1e2f4a10"
        initial={{ ...initial, fromAccountId: CASH.id, toAccountId: BANK.id, toCurrency: "JPY", amount: "100.00", toAmount: "11250" }}
        accounts={[accounts[0], { ...BANK, currency: "JPY" }]}
        preferredCurrency="SGD"
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('id="edit-transfer-to-amount"');
    expect(html).toContain("What arrived in BDO debit, after any conversion.");
    expect(html).toContain("Saved as an expense on Cash.");
    expect(html).toMatch(/disabled="" aria-disabled="true"[^>]*>Save changes<\/button>/);
    expect(html).not.toMatch(/id="transfer-/);
  });

  test("To never offers the account chosen in From", () => {
    const html = renderToStaticMarkup(
      <TransferForm
        mode="new"
        initial={{ ...initial, fromAccountId: CASH.id }}
        accounts={accounts}
        preferredCurrency="SGD"
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    const to = html.slice(html.indexOf('id="transfer-to"'));
    expect(to.slice(0, to.indexOf("</select>"))).not.toContain(CASH.id);
  });
});
