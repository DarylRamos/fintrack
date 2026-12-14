import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { AccountDetailsView } from "@/components/accounts/account-details-view";
import { archivedMessage, archiveNotice } from "@/components/accounts/archive-account-dialog";
import { DeleteAccountContent, rulesDeletedText } from "@/components/accounts/delete-account-dialog";
import { RecurringLink } from "@/components/recurring/recurring-link";
import {
  endsText,
  nextDates,
  resumedMessage,
  ruleAddedMessage,
  ruleRowLabel,
  ruleStateText,
  ruleSummary,
  schedulePreview,
} from "@/components/recurring/recurring-text";
import { RuleDetailsView } from "@/components/recurring/rule-details-view";
import { RuleForm } from "@/components/recurring/rule-form";
import { RuleListView } from "@/components/recurring/rule-list-view";
import { TransactionDetailsView } from "@/components/transactions/transaction-details-view";
import { TransactionForm } from "@/components/transactions/transaction-form";
import { Dialog } from "@/components/ui/dialog";
import type { AccountView } from "@/lib/db/accounts";
import type { RuleView } from "@/lib/db/recurring-rules";

import { transactionView } from "./transfer-fixtures";

// Unit 4.1a: the Recurring page, a rule's page and the rule form, rendered with react-dom/server in Vitest's
// node environment (code-standards.md). See context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it
// shows.

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/transactions/recurring",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/app/(app)/transactions/recurring/actions", () => ({
  createRecurringRule: vi.fn(),
  updateRecurringRule: vi.fn(),
  pauseRecurringRule: vi.fn(),
  resumeRecurringRule: vi.fn(),
  deleteRecurringRule: vi.fn(),
}));

// The rule form shares a helper with the transaction form, whose module loads these.
vi.mock("@/app/(app)/transactions/actions", () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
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

const NBSP = " ";
const account = { id: "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c", name: "Cash", currency: "SGD", archived: false };
const lists = {
  categories: [{ id: "c1", type: "expense" as const, name: "Housing" }],
  accounts: [account],
  preferredCurrency: "SGD" as const,
};

const rent: RuleView = {
  id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10",
  type: "expense",
  amount: "1800.00",
  currency: "SGD",
  description: "Rent",
  category: { id: "c1", name: "Housing" },
  account: { id: account.id, name: "Cash", archived: false },
  unit: "month",
  count: 1,
  startsOn: "2027-01-31",
  endsOn: null,
  occurrenceLimit: 12,
  postedCount: 3,
  lastPostedOn: "2027-03-31",
  nextDueOn: "2027-04-30",
  paused: false,
  status: "active",
};
const paused: RuleView = { ...rent, id: "8d444840-9dc0-41c8-8f38-8a7b1e2f4a10", description: "Gym", paused: true, status: "paused", nextDueOn: null };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-04-10T04:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("wording", () => {
  test("a row's summary, state and accessible name", () => {
    expect(ruleSummary(rent)).toBe("Every month on day 31 · Expense · Housing · Cash");
    expect(ruleStateText(rent)).toBe("Next 30 Apr 2027");
    expect(ruleStateText(paused)).toBe("Paused");
    expect(ruleStateText({ status: "ended", nextDueOn: null })).toBe("Ended");
    expect(ruleRowLabel(rent)).toBe(`Rent, expense, every month on day 31, Housing, Cash, -SGD${NBSP}1,800.00, next 30 Apr 2027`);
  });

  test("ends", () => {
    expect(endsText(rent)).toBe("After 12 times (3 added)");
    expect(endsText({ endsOn: "2027-12-31", occurrenceLimit: null, postedCount: 0 })).toBe("31 Dec 2027");
    expect(endsText({ endsOn: null, occurrenceLimit: null, postedCount: 0 })).toBe("Never");
  });

  test("next dates stop at the limit; a paused rule has none", () => {
    expect(nextDates(rent)).toEqual(["2027-04-30", "2027-05-31", "2027-06-30"]);
    expect(nextDates({ ...rent, postedCount: 11 })).toEqual(["2027-04-30"]);
    expect(nextDates(paused)).toEqual([]);
  });

  test("the form's preview: three dates, the month-end hint and the last date", () => {
    const schedule = { unit: "month" as const, count: 1, startsOn: "2027-01-31", endsOn: null };
    expect(schedulePreview(schedule, { occurrenceLimit: 3, postedCount: 0, lastPostedOn: null }, "2027-01-10")).toEqual({
      next: "Next: 31 Jan 2027, 28 Feb 2027, 31 Mar 2027",
      hints: ["In shorter months, it falls on the last day.", "Last on 31 Mar 2027 if never paused."],
    });
    expect(schedulePreview(schedule, { occurrenceLimit: 1, postedCount: 1, lastPostedOn: "2027-01-31" }, "2027-02-10")).toEqual({
      next: "No more dates: it has ended.",
      hints: [],
    });
  });
});

describe("the Recurring page", () => {
  test("empty state", () => {
    const html = renderToStaticMarkup(<RuleListView rules={[]} lists={lists} />);
    expect(html).toContain("No recurring transactions yet.");
    expect(html).toContain("Add recurring transaction");
  });

  test("rows link to each rule's page and say their state in words", () => {
    const html = renderToStaticMarkup(<RuleListView rules={[rent, paused]} lists={lists} />);
    expect(html).toContain(`href="/transactions/recurring/${rent.id}"`);
    expect(html).toContain("Next 30 Apr 2027");
    expect(html).toContain("Paused");
    expect(html).toContain("Rent");
    expect(html).toContain("Gym");
  });

  test("the Recurring button on Transactions", () => {
    const html = renderToStaticMarkup(<RecurringLink />);
    expect(html).toContain('href="/transactions/recurring"');
    expect(html).toContain("Recurring");
  });
});

describe("a rule's page", () => {
  test("an active rule: details, next dates, Pause", () => {
    const html = renderToStaticMarkup(
      <RuleDetailsView rule={rent} categories={lists.categories} accounts={lists.accounts} preferredCurrency="SGD" />,
    );
    expect(html).toContain("Every month on day 31 (the last day in shorter months)");
    expect(html).toContain("After 12 times (3 added)");
    expect(html).toContain("30 Apr 2027");
    expect(html).toContain("Pause");
    expect(html).not.toContain("Resume");
    expect(html).toContain("Delete");
  });

  test("a paused rule: the tag and Resume", () => {
    const html = renderToStaticMarkup(
      <RuleDetailsView rule={paused} categories={lists.categories} accounts={lists.accounts} preferredCurrency="SGD" />,
    );
    expect(html).toContain("Paused");
    expect(html).toContain("Resume");
  });
});

describe("the rule form", () => {
  test("new: every field, with today's start and a monthly repeat", () => {
    const html = renderToStaticMarkup(
      <RuleForm
        mode="new"
        {...lists}
        initial={{
          type: "expense",
          amount: "",
          currency: "SGD",
          accountId: account.id,
          categoryId: "",
          description: "",
          startsOn: "",
          unit: "month",
          count: 1,
          endsKind: "never",
          endsOn: "",
          endsAfter: "",
        }}
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    for (const text of ["Starts on", "Repeats", "Every month", "Every 2 weeks", "Custom", "Ends", "Never", "On a date", "After"]) {
      expect(html).toContain(text);
    }
    // The inputs are uncontrolled; the preview shows the start defaulting to today in Singapore.
    expect(html).toContain("Next: 10 Apr 2027, 10 May 2027, 10 Jun 2027");
    expect(html).toContain("Add recurring transaction");
    expect(html).toContain("aria-live=\"polite\"");
  });
});

// Unit 4.1b: the Repeat option, the entry page's line, and accounts with recurring rules.
describe("Repeat in Add transaction (unit 4.1b)", () => {
  const entry = {
    type: "expense" as const,
    amount: "",
    currency: "SGD" as const,
    occurredOn: "2027-04-10",
    description: "",
    accountId: account.id,
    categoryId: "",
    tags: [],
  };
  const formLists = { ...lists, tagSuggestions: [] };

  test("off: the checkbox and its helper, no schedule fields", () => {
    const html = renderToStaticMarkup(
      <TransactionForm mode="new" {...formLists} initial={entry} onSaved={() => {}} onCancel={() => {}} />,
    );
    expect(html).toContain('id="transaction-repeat"');
    expect(html).toContain("Repeat");
    expect(html).toContain("Tags and receipts stay with this entry; later entries get the rest.");
    expect(html).not.toContain('id="transaction-repeat-repeats"');
  });

  test("on: the schedule fields under it, and the preview counts this entry as the first", () => {
    const html = renderToStaticMarkup(
      <TransactionForm
        mode="new"
        {...formLists}
        initial={{ ...entry, repeat: { unit: "month", count: 1, endsKind: "after", endsOn: "", endsAfter: "3" } }}
        onSaved={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('id="transaction-repeat-repeats"');
    expect(html).toContain('name="repeat.endsKind"');
    expect(html).toContain("Next: 10 May 2027, 10 Jun 2027");
    expect(html).toContain("Last on 10 Jun 2027 if never paused.");
  });

  test("the Edit dialog has no Repeat", () => {
    const html = renderToStaticMarkup(
      <TransactionForm mode="edit" id="t1" {...formLists} initial={entry} onSaved={() => {}} onCancel={() => {}} />,
    );
    expect(html).not.toContain("repeat");
  });
});

describe("an entry's page (unit 4.1b)", () => {
  const props = {
    categories: [],
    tagSuggestions: [],
    accounts: [],
    preferredCurrency: "SGD" as const,
    receipts: [],
    converted: { kind: "same" as const },
  };

  test("an entry added by a rule says so and links to it", () => {
    const html = renderToStaticMarkup(
      <TransactionDetailsView
        transaction={transactionView()}
        {...props}
        ruleLink={{ ruleId: rent.id, unit: "month", count: 1, startsOn: "2027-01-31" }}
      />,
    );
    expect(html).toContain("Repeats every month on day 31.");
    expect(html).toContain(`href="/transactions/recurring/${rent.id}"`);
    expect(html).toContain("View recurring transaction");
  });

  test("without a rule (or after its rule was deleted) there is no line", () => {
    const html = renderToStaticMarkup(<TransactionDetailsView transaction={transactionView()} {...props} ruleLink={null} />);
    expect(html).not.toContain("Repeats");
    expect(html).not.toContain("View recurring transaction");
  });
});

describe("accounts with recurring rules (unit 4.1b)", () => {
  const cash: AccountView = {
    id: account.id,
    name: "Cash",
    kind: "cash",
    currency: "SGD",
    openingBalance: "0.00",
    balance: "0.00",
    archived: false,
    transactionCount: 0,
    transferCount: 0,
  };

  test("the archive notice and status", () => {
    expect(archiveNotice(1)).toBe("It has 1 active recurring transaction. Archiving pauses it; nothing more is added to this account.");
    expect(archiveNotice(2)).toBe(
      "It has 2 active recurring transactions. Archiving pauses them; nothing more is added to this account.",
    );
    expect(archivedMessage(0)).toBe("Account archived.");
    expect(archivedMessage(2)).toBe("Account archived. 2 recurring transactions paused.");
  });

  test("the account's page links to its rules", () => {
    const html = renderToStaticMarkup(
      <AccountDetailsView account={cash} preferredCurrency="SGD" converted={{ kind: "same" }} rules={{ total: 2, active: 1 }} />,
    );
    expect(html).toContain('href="/transactions/recurring"');
    expect(html).toContain("2 recurring transactions");
    const none = renderToStaticMarkup(<AccountDetailsView account={cash} preferredCurrency="SGD" converted={{ kind: "same" }} />);
    expect(none).not.toContain("recurring transaction");
  });

  test("the delete dialog names the rules that go with it", () => {
    expect(rulesDeletedText(0)).toBeNull();
    expect(rulesDeletedText(1)).toBe("Its recurring transaction is deleted too.");
    expect(rulesDeletedText(2)).toBe("Its 2 recurring transactions are deleted too.");
    const html = renderToStaticMarkup(
      <Dialog open>
        <DeleteAccountContent account={cash} ruleCount={2} onCancel={() => {}} onPendingChange={() => {}} />
      </Dialog>,
    );
    expect(html).toContain("Its 2 recurring transactions are deleted too.");
  });
});

describe("status after a save that adds today's entry (unit 4.2, Question C)", () => {
  test("adding a rule", () => {
    expect(ruleAddedMessage(true)).toBe("Recurring transaction added. Today's entry is added too.");
    expect(ruleAddedMessage(false)).toBe("Recurring transaction added.");
  });

  test("resuming a rule", () => {
    expect(resumedMessage("2027-02-10", true)).toBe("Resumed. Today's entry is added.");
    expect(resumedMessage("2027-02-10", false)).toBe("Resumed. Next on 10 Feb 2027.");
    expect(resumedMessage(null, false)).toBe("Resumed. It has no more dates.");
  });
});
