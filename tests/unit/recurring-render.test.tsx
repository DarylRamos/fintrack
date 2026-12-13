import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { RecurringLink } from "@/components/recurring/recurring-link";
import { endsText, nextDates, ruleRowLabel, ruleStateText, ruleSummary, schedulePreview } from "@/components/recurring/recurring-text";
import { RuleDetailsView } from "@/components/recurring/rule-details-view";
import { RuleForm } from "@/components/recurring/rule-form";
import { RuleListView } from "@/components/recurring/rule-list-view";
import type { RuleView } from "@/lib/db/recurring-rules";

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
