import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

// The views call `useRouter` and `useSearchParams`, which need Next's app router outside a request;
// stubs are enough for a server render. The actions are never called while rendering.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(app)/accounts/actions", () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  setAccountArchived: vi.fn(),
  deleteAccount: vi.fn(),
}));

import { ARCHIVE_FIRST_HINT, AccountDetailsView } from "@/components/accounts/account-details-view";
import { accountRowLabel } from "@/components/accounts/account-row";
import {
  accountActions,
  accountMoney,
  accountOptionLabel,
  accountSummary,
  entryAccountName,
  historyText,
  transactionCountText,
} from "@/components/accounts/account-text";
import { ACCOUNT_DONE_MESSAGES, AccountsView } from "@/components/accounts/accounts-view";
import {
  DeleteAccountContent,
  deleteAccountWording,
  needsConfirmation,
} from "@/components/accounts/delete-account-dialog";
import { Dialog } from "@/components/ui/dialog";
import type { AccountView } from "@/lib/db/accounts";

// The Accounts page (unit 2.4), rendered without data access, and its wording. See
// context/feature-specs/phase-2/2.4-accounts.md, Pages and UI.

const NBSP = " ";

const cash: AccountView = {
  id: "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c",
  name: "Cash",
  kind: "cash",
  currency: "SGD",
  openingBalance: "50.00",
  balance: "37.50",
  archived: false,
  transactionCount: 1,
  transferCount: 0,
};

const card: AccountView = {
  id: "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d",
  name: "Visa card",
  kind: "credit_card",
  currency: "SGD",
  openingBalance: "-1200.00",
  balance: "-1200.00",
  archived: false,
  transactionCount: 0,
  transferCount: 0,
};

const gcash: AccountView = {
  id: "0c1e9c55-7a0d-4f7f-b5a5-8f51d6f1e0a2",
  name: "GCash",
  kind: "e_wallet",
  currency: "PHP",
  openingBalance: "0.00",
  balance: "-250.00",
  archived: true,
  transactionCount: 12,
  transferCount: 3,
};

function render(accounts: AccountView[]): string {
  return renderToStaticMarkup(<AccountsView accounts={accounts} preferredCurrency="SGD" total={null} />);
}

describe("account wording", () => {
  test("counts transactions", () => {
    expect(transactionCountText(0)).toBe("No transactions");
    expect(transactionCountText(1)).toBe("1 transaction");
    expect(transactionCountText(12)).toBe("12 transactions");
  });

  test("the row's muted line names the kind, the currency and the count", () => {
    expect(accountSummary(gcash)).toBe("E-wallet · PHP · 12 transactions");
    expect(accountSummary(card)).toBe("Credit card · SGD · No transactions");
    expect(accountSummary({ ...cash, kind: "bank" })).toBe("Bank account · SGD · 1 transaction");
  });

  test("balances keep their sign", () => {
    expect(accountMoney("-1200.00", "SGD")).toBe(`-SGD${NBSP}1,200.00`);
    expect(accountMoney("0.00", "PHP")).toBe("₱0.00");
    expect(accountMoney("1500", "JPY")).toBe("¥1,500");
    expect(accountMoney("12.00", "BGN")).toBe("BGN 12.00");
  });

  test("an account's page offers Delete on an active account only when unused, and always on an archived one", () => {
    expect(accountActions(cash)).toEqual(["edit", "archive"]);
    expect(accountActions(card)).toEqual(["edit", "archive", "delete"]);
    expect(accountActions(gcash)).toEqual(["restore", "delete"]);
    expect(accountActions({ ...gcash, transactionCount: 0 })).toEqual(["restore", "delete"]);
    // Unit 2.5: transfers count as history too (F3).
    expect(accountActions({ ...card, transferCount: 1 })).toEqual(["edit", "archive"]);
  });

  test("only an archived account with history needs its name typed and offers the checkbox", () => {
    expect(needsConfirmation(gcash)).toBe(true);
    expect(needsConfirmation({ ...gcash, transactionCount: 0 })).toBe(true);
    expect(needsConfirmation({ ...gcash, transactionCount: 0, transferCount: 0 })).toBe(false);
    expect(needsConfirmation(cash)).toBe(false);
  });

  test("the delete dialog says what deleting with history covers, each part only when not 0 (unit 2.5)", () => {
    expect(historyText(gcash)).toBe("12 transactions and 3 transfers");
    expect(historyText({ transactionCount: 1, transferCount: 0 })).toBe("1 transaction");
    expect(historyText({ transactionCount: 0, transferCount: 1 })).toBe("1 transfer");
  });

  test("an entry's account name marks a deleted account (unit 2.5, F1)", () => {
    expect(entryAccountName({ name: "Cash", deleted: false })).toBe("Cash");
    expect(entryAccountName({ name: "Cash", deleted: true })).toBe("Cash (deleted)");
    expect(accountOptionLabel({ name: "Cash", currency: "SGD", archived: true, deleted: true })).toBe(
      "Cash · SGD (deleted)",
    );
  });

  test("the transaction form's options name the currency, and mark an archived account", () => {
    expect(accountOptionLabel(cash)).toBe("Cash · SGD");
    expect(accountOptionLabel(gcash)).toBe("GCash · PHP (archived)");
  });
});

describe("AccountsView", () => {
  test("each row shows the name, the muted line and the balance", () => {
    const html = render([cash, card]);
    expect(html).toContain(">Cash<");
    expect(html).toContain("Cash · SGD · 1 transaction");
    expect(html).toContain(`SGD${NBSP}37.50`);
    expect(html).toContain("Credit card · SGD · No transactions");
    expect(html).toContain(`-SGD${NBSP}1,200.00`);
    expect(html).toContain("tabular-nums");
  });

  test("each row is one link to the account's page, named with what it shows, and has no menu", () => {
    const html = render([cash, gcash]);
    expect(html).toContain(`href="/accounts/${cash.id}"`);
    expect(html).toContain(`href="/accounts/${gcash.id}"`);
    expect(accountRowLabel(cash)).toBe(`Cash, Cash · SGD · 1 transaction, SGD${NBSP}37.50`);
    expect(accountRowLabel(gcash)).toBe("GCash, archived, E-wallet · PHP · 12 transactions, -₱250.00");
    expect(html).not.toContain("Actions for");
  });

  test("the list's status messages are for deleting on an account's page", () => {
    expect(ACCOUNT_DONE_MESSAGES).toEqual({
      deleted: "Account deleted.",
      "deleted-all": "Account and its transactions deleted.",
    });
  });

  test("keeps the order it is given, with archived accounts in their own section and tagged", () => {
    const html = render([card, cash, gcash]);
    expect(html.indexOf("Visa card")).toBeLessThan(html.indexOf(">Cash<"));
    expect(html).toContain(">Archived</h2>");
    expect(html.indexOf(">Archived</h2>")).toBeLessThan(html.indexOf(">GCash<"));
    expect(html).toContain(`-₱250.00`);
    expect(html.match(/>Archived<\/span>/g)).toHaveLength(1);
  });

  test("shows no Archived section when none are archived", () => {
    expect(render([cash])).not.toContain(">Archived</h2>");
  });

  test("never shows a total across accounts", () => {
    expect(render([cash, card])).not.toMatch(/total/i);
  });

  test("offers Add account once, with the status pop-up's empty live region", () => {
    const html = render([cash]);
    expect(html.match(/Add account/g)).toHaveLength(1);
    expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*><\/p>/);
  });

  test("the empty state is one sentence and one action", () => {
    const html = render([]);
    expect(html).toContain("No accounts yet. Add the cash, cards and bank accounts you pay with.");
    expect(html.match(/Add account/g)).toHaveLength(1);
    expect(html).not.toContain("<ul");
  });
});

describe("AccountDetailsView (owner's UI change of 2026-11-29)", () => {
  function details(account: AccountView): string {
    return renderToStaticMarkup(<AccountDetailsView account={account} preferredCurrency="SGD" converted={{ kind: "same" }} />);
  }

  // The toolbar's button labels, in order (each starts with its decorative icon).
  function buttons(html: string): string[] {
    return [...html.matchAll(/<button[^>]*>(?:<svg.*?<\/svg>)?([^<]+)<\/button>/g)].map((match) => match[1]);
  }

  test("shows the balance and the details", () => {
    const html = details(card);
    expect(html).toContain(`-SGD${NBSP}1,200.00`);
    expect(html).toContain(">Credit card<");
    expect(html).toContain("SGD – ");
    expect(html).toContain(">No transactions<");
    expect(html).toContain("tabular-nums");
  });

  test("an unused active account offers Edit, Archive and Delete", () => {
    const html = details(card);
    expect(buttons(html)).toEqual(["Edit", "Archive", "Delete"]);
    expect(html).not.toContain(ARCHIVE_FIRST_HINT);
  });

  test("a used active account can't be deleted, and the page says how", () => {
    const html = details(cash);
    expect(buttons(html)).toEqual(["Edit", "Archive"]);
    expect(html).toContain("To delete this account, archive it first.");
  });

  test("an archived account offers Restore and Delete, tagged Archived", () => {
    const html = details(gcash);
    expect(buttons(html)).toEqual(["Restore", "Delete"]);
    expect(html).toContain(">Archived</span>");
    expect(html).not.toContain(ARCHIVE_FIRST_HINT);
  });

  test("View transactions comes first and opens the history filtered to the account (unit 2.6, Question G)", () => {
    for (const account of [cash, card, gcash]) {
      const html = details(account);
      const link = new RegExp(`<a[^>]*href="/transactions\\?account=${account.id}"[^>]*>(?:<svg.*?</svg>)?View transactions</a>`);
      expect(html).toMatch(link);
      expect(html.indexOf("View transactions")).toBeLessThan(html.indexOf("<button"));
    }
  });

  test("starts with an empty polite status line and no dialog open", () => {
    const html = details(cash);
    expect(html).toMatch(/<p role="status" aria-live="polite"[^>]*><\/p>/);
    expect(html).not.toContain("Save changes");
  });
});

describe("the delete dialog (unit 2.5, owner's answers F, F1, F2 and F4)", () => {
  function dialog(account: AccountView): string {
    return renderToStaticMarkup(
      <Dialog open>
        <DeleteAccountContent account={account} onCancel={() => {}} onPendingChange={() => {}} />
      </Dialog>,
    );
  }

  test("an unused account asks once: no checkbox, no name", () => {
    const html = dialog({ ...card, archived: true });
    expect(html).toContain("Delete this account?");
    expect(html).toContain("Your other accounts keep their balances.");
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain("Type the account&#x27;s name to confirm");
    expect(html).toMatch(/>Delete<\/button>/);
  });

  test("an archived account with history offers the checkbox, unchecked, and always asks for the name", () => {
    const html = dialog(gcash);
    expect(html).toMatch(/<input type="checkbox"[^>]*>/);
    expect(html).not.toMatch(/<input type="checkbox"[^>]*checked/);
    expect(html).toContain("Also delete its transactions");
    expect(html).toContain("12 transactions and 3 transfers");
    expect(html).toContain("Type the account&#x27;s name to confirm");
    // Off until the name matches.
    expect(html).toMatch(/<button type="button" disabled="" aria-disabled="true"[^>]*>Delete account<\/button>/);
    expect(html).toContain("They stay in your history, shown as “GCash (deleted)”.");
  });

  test("the note and the button follow the checkbox", () => {
    expect(deleteAccountWording("GCash", { confirm: false, withHistory: false })).toEqual({ note: null, button: "Delete" });
    expect(deleteAccountWording("GCash", { confirm: true, withHistory: false }).button).toBe("Delete account");
    const all = deleteAccountWording("GCash", { confirm: true, withHistory: true });
    expect(all.button).toBe("Delete account and transactions");
    expect(all.note).toContain("its side of each transfer are deleted for good");
    expect(all.note).toContain("balances don’t change");
  });
});
