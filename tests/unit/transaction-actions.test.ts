import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// The session helper, the data layer and Next's redirect are mocked, so no database is touched and
// `server-only` is never loaded. `redirect` throws in Next.js; the mock throws a marker the same way.
// See context/feature-specs/phase-2/2.2-transaction-create-edit-delete.md, Server Actions.
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
// Unit 2.7: a successful delete removes leftover receipt files after the response.
vi.mock("@/lib/attachments/cleanup", () => ({ removeLeftoverFiles: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn((task: () => unknown) => void task()) }));
vi.mock("@/lib/db/transactions", () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
}));
// Unit 4.1b: Repeat saves the entry with its recurring rule.
vi.mock("@/lib/db/recurring-rules", () => ({ createRuleWithFirstEntry: vi.fn() }));
// Unit 6.3: the alerts a save calls for (raising them is tested in notification-raise.test.ts).
vi.mock("@/lib/notifications/raise", () => ({ alertAfterSave: vi.fn(), savedEntry: vi.fn((view: { id: string }) => ({ id: view.id })) }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectMarker(url);
  }),
}));

class RedirectMarker extends Error {
  constructor(readonly url: string) {
    super("redirect");
  }
}

import { createTransaction, deleteTransaction, updateTransaction } from "@/app/(app)/transactions/actions";
import { getSignedInUser } from "@/lib/auth/session";
import * as rules from "@/lib/db/recurring-rules";
import * as data from "@/lib/db/transactions";
import type { TransactionView } from "@/lib/db/transactions";
import { alertAfterSave } from "@/lib/notifications/raise";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };
const id = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";
const accountId = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const valid = {
  type: "expense",
  amount: "45",
  currency: "SGD",
  occurredOn: "2026-11-20",
  description: "Secret groceries 9f2c",
  accountId,
};
const saved: TransactionView = {
  id,
  type: "expense",
  amount: "45.00",
  currency: "SGD",
  occurredOn: "2026-11-20",
  description: "x",
  category: null,
  tags: [],
  account: { id: accountId, name: "Cash", archived: false, deleted: false },
  transferId: null,
  attachmentCount: 0,
  createdAt: "2026-11-20T10:00:00.000Z",
};

function logged(): string {
  return JSON.stringify(vi.mocked(console.error).mock.calls);
}

async function redirectOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(RedirectMarker);
  return (error as RedirectMarker).url;
}

function dbError(): Error {
  // Prisma errors carry a P#### code; the message can hold values, which must never be logged.
  return Object.assign(new Error("insert failed for Secret groceries 9f2c 45.00 owner@example.com"), {
    name: "PrismaClientKnownRequestError",
    code: "P1001",
  });
}

beforeEach(() => {
  vi.mocked(getSignedInUser).mockReset().mockResolvedValue(user);
  vi.mocked(data.createTransaction).mockReset().mockResolvedValue(saved);
  vi.mocked(data.updateTransaction).mockReset().mockResolvedValue(saved);
  vi.mocked(data.deleteTransaction).mockReset().mockResolvedValue(true);
  vi.mocked(alertAfterSave).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const notSignedIn = { error: { code: "NOT_SIGNED_IN", message: "Your session has ended. Sign in again." } };
const notFound = { error: { code: "NOT_FOUND", message: "This transaction no longer exists." } };

describe("createTransaction", () => {
  test("refuses a browser without a finished session (signed out, or 2FA owed)", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await createTransaction(valid)).toEqual(notSignedIn);
    expect(data.createTransaction).not.toHaveBeenCalled();
  });

  test("refuses invalid input with field errors, and saves nothing", async () => {
    expect(await createTransaction({ ...valid, amount: "12.345", description: "" })).toEqual({
      error: {
        code: "INVALID_INPUT",
        message: "Check the highlighted fields.",
        fieldErrors: {
          amount: ["SGD amounts have at most 2 decimal places."],
          description: ["Enter a description."],
        },
      },
    });
    expect(data.createTransaction).not.toHaveBeenCalled();
  });

  test("saves for the session's user only, with canonical values, and returns the ID with no redirect", async () => {
    // The Add dialog closes and the list refreshes itself (owner's UI change of 2026-11-30).
    expect(await createTransaction({ ...valid, id: "x", userId: "someone-else" })).toEqual({ data: { id } });
    expect(data.createTransaction).toHaveBeenCalledWith(user.userId, {
      type: "expense",
      amount: "45.00",
      currency: "SGD",
      occurredOn: "2026-11-20",
      description: "Secret groceries 9f2c",
      accountId,
      categoryId: null,
      tags: [],
    });
  });

  test("an account is required (unit 2.4)", async () => {
    expect(await createTransaction({ ...valid, accountId: "" })).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { accountId: ["Choose an account."] } },
    });
    expect(data.createTransaction).not.toHaveBeenCalled();
  });

  test("an account that isn't one of the user's in this currency is a field error, and nothing is logged", async () => {
    vi.mocked(data.createTransaction).mockResolvedValue({ error: "account" });
    expect(await createTransaction(valid)).toEqual({
      error: {
        code: "INVALID_INPUT",
        message: "Check the highlighted fields.",
        fieldErrors: { accountId: ["Choose an account from the list."] },
      },
    });
    expect(console.error).not.toHaveBeenCalled();
  });

  test("passes the category and normalized tags to the data layer (unit 2.3)", async () => {
    const categoryId = "5c2f4b8e-1d3a-4e6f-9a7b-2c8d0e1f3a4b";
    expect(await createTransaction({ ...valid, categoryId, tags: [" Secret-tag ", "secret-TAG", ""] })).toEqual({
      data: { id },
    });
    expect(data.createTransaction).toHaveBeenCalledWith(
      user.userId,
      expect.objectContaining({ categoryId, tags: ["Secret-tag"] }),
    );
  });

  test("a category that isn't one of the user's of this type is a field error, and nothing is logged", async () => {
    vi.mocked(data.createTransaction).mockResolvedValue({ error: "category" });
    expect(await createTransaction({ ...valid, categoryId: "5c2f4b8e-1d3a-4e6f-9a7b-2c8d0e1f3a4b" })).toEqual({
      error: {
        code: "INVALID_INPUT",
        message: "Check the highlighted fields.",
        fieldErrors: { categoryId: ["Choose a category from the list."] },
      },
    });
    expect(console.error).not.toHaveBeenCalled();
  });

  test("invalid tags are refused before the data layer", async () => {
    const result = await createTransaction({ ...valid, tags: ["a,b"] });
    expect(result).toMatchObject({ error: { code: "INVALID_INPUT", fieldErrors: { tags: expect.any(Array) } } });
    expect(data.createTransaction).not.toHaveBeenCalled();
  });

  test("a failed save returns SAVE_FAILED and logs only the error's name and code", async () => {
    vi.mocked(data.createTransaction).mockRejectedValue(dbError());
    expect(await createTransaction(valid)).toEqual({
      error: { code: "SAVE_FAILED", message: "Couldn't save this transaction. Try again." },
    });
    expect(logged()).toContain("[transactions] createTransaction failed: PrismaClientKnownRequestError (P1001)");
    for (const secret of ["Secret groceries", "45.00", "owner@example.com", user.userId]) {
      expect(logged()).not.toContain(secret);
    }
  });
});

describe("createTransaction with Repeat (unit 4.1b)", () => {
  // 04:00 UTC on 10 Jan 2027 is noon in Singapore, the app's zone.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-10T04:00:00.000Z"));
    vi.mocked(rules.createRuleWithFirstEntry).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const repeating = { ...valid, occurredOn: "2027-01-25", repeat: { unit: "month", count: "1", endsKind: "after", endsAfter: "12" } };
  const rule = { unit: "month", count: 1, startsOn: "2027-01-25" } as rules.RuleView;

  test("saves the entry with its rule, and says how often it repeats", async () => {
    vi.mocked(rules.createRuleWithFirstEntry).mockResolvedValue({ transaction: saved, rule });
    expect(await createTransaction(repeating)).toEqual({ data: { id, repeats: "every month on day 25" } });
    expect(rules.createRuleWithFirstEntry).toHaveBeenCalledWith(
      user.userId,
      expect.objectContaining({
        occurredOn: "2027-01-25",
        amount: "45.00",
        repeat: { unit: "month", count: 1, endsKind: "after", endsOn: null, endsAfter: 12 },
      }),
      "2027-01-10",
    );
    expect(data.createTransaction).not.toHaveBeenCalled();
  });

  test("without Repeat (null or left out) it is a plain entry", async () => {
    expect(await createTransaction({ ...valid, repeat: null })).toEqual({ data: { id } });
    expect(rules.createRuleWithFirstEntry).not.toHaveBeenCalled();
    expect(vi.mocked(data.createTransaction).mock.calls[0][1]).not.toHaveProperty("repeat");
  });

  test("a past Date and a limit of 1 are refused before the data layer", async () => {
    const result = await createTransaction({
      ...repeating,
      occurredOn: "2027-01-09",
      repeat: { ...repeating.repeat, endsAfter: "1" },
    });
    expect(result).toMatchObject({
      error: {
        code: "INVALID_INPUT",
        fieldErrors: {
          occurredOn: ["A repeating entry starts today or later."],
          repeat: ["This entry is the first; choose at least 2."],
        },
      },
    });
    expect(rules.createRuleWithFirstEntry).not.toHaveBeenCalled();
  });

  test("refusals: the account and category as fields, the 50-rule limit for the form", async () => {
    vi.mocked(rules.createRuleWithFirstEntry).mockResolvedValueOnce({ error: "account" });
    expect(await createTransaction(repeating)).toMatchObject({ error: { fieldErrors: { accountId: ["Choose an account from the list."] } } });
    vi.mocked(rules.createRuleWithFirstEntry).mockResolvedValueOnce({ error: "category" });
    expect(await createTransaction(repeating)).toMatchObject({ error: { fieldErrors: { categoryId: [expect.any(String)] } } });
    vi.mocked(rules.createRuleWithFirstEntry).mockResolvedValueOnce({ error: "limit" });
    expect(await createTransaction(repeating)).toEqual({
      error: { code: "INVALID_INPUT", message: "You can have up to 50 recurring transactions." },
    });
  });

  test("a failed save returns SAVE_FAILED and logs no values", async () => {
    vi.mocked(rules.createRuleWithFirstEntry).mockRejectedValue(dbError());
    expect(await createTransaction(repeating)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(logged()).not.toMatch(/Secret|45\.00|owner@/);
  });
});

describe("updateTransaction", () => {
  test("refuses a browser without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await updateTransaction(id, valid)).toEqual(notSignedIn);
    expect(data.updateTransaction).not.toHaveBeenCalled();
  });

  test.each([["not-a-uuid"], [""], [undefined], [42]])("a malformed ID (%j) is NOT_FOUND, with no query", async (bad) => {
    expect(await updateTransaction(bad, valid)).toEqual(notFound);
    expect(data.updateTransaction).not.toHaveBeenCalled();
  });

  test("refuses invalid input", async () => {
    const result = await updateTransaction(id, { ...valid, type: "transfer" });
    expect(result).toMatchObject({ error: { code: "INVALID_INPUT", fieldErrors: { type: ["Choose income or expense."] } } });
    expect(data.updateTransaction).not.toHaveBeenCalled();
  });

  test("a missing or other user's transaction is NOT_FOUND", async () => {
    vi.mocked(data.updateTransaction).mockResolvedValue(null);
    expect(await updateTransaction(id, valid)).toEqual(notFound);
  });

  test("updates for the session's user and returns the ID, with no redirect (the page refreshes itself)", async () => {
    expect(await updateTransaction(id, valid)).toEqual({ data: { id } });
    expect(data.updateTransaction).toHaveBeenCalledWith(user.userId, id, expect.objectContaining({ amount: "45.00" }));
  });

  test("a refused account on update is a field error, not NOT_FOUND (unit 2.4)", async () => {
    vi.mocked(data.updateTransaction).mockResolvedValue({ error: "account" });
    expect(await updateTransaction(id, valid)).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { accountId: ["Choose an account from the list."] } },
    });
  });

  test("a refused category on update is a field error, not NOT_FOUND", async () => {
    vi.mocked(data.updateTransaction).mockResolvedValue({ error: "category" });
    expect(await updateTransaction(id, valid)).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { categoryId: ["Choose a category from the list."] } },
    });
  });

  test("a failed update returns SAVE_FAILED with safe logging", async () => {
    vi.mocked(data.updateTransaction).mockRejectedValue(dbError());
    expect(await updateTransaction(id, valid)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(logged()).toContain("[transactions] updateTransaction failed: PrismaClientKnownRequestError (P1001)");
    expect(logged()).not.toContain(id);
  });
});

describe("deleteTransaction", () => {
  test("refuses a browser without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await deleteTransaction(id)).toEqual(notSignedIn);
    expect(data.deleteTransaction).not.toHaveBeenCalled();
  });

  test("a malformed ID is NOT_FOUND, with no query", async () => {
    expect(await deleteTransaction("1; drop table transactions")).toEqual(notFound);
    expect(data.deleteTransaction).not.toHaveBeenCalled();
  });

  test("a missing or other user's transaction is NOT_FOUND", async () => {
    vi.mocked(data.deleteTransaction).mockResolvedValue(false);
    expect(await deleteTransaction(id)).toEqual(notFound);
  });

  test("deletes for the session's user, then goes to the list", async () => {
    expect(await redirectOf(deleteTransaction(id))).toBe("/transactions?done=deleted");
    expect(data.deleteTransaction).toHaveBeenCalledWith(user.userId, id);
  });

  test("a failed delete returns DELETE_FAILED with safe logging", async () => {
    vi.mocked(data.deleteTransaction).mockRejectedValue(new TypeError("boom 45.00"));
    expect(await deleteTransaction(id)).toEqual({
      error: { code: "DELETE_FAILED", message: "Couldn't delete this transaction. Try again." },
    });
    expect(logged()).toContain("[transactions] deleteTransaction failed: TypeError (none)");
    expect(logged()).not.toContain("45.00");
  });
});

describe("alerts (unit 6.3)", () => {
  test("an added and an edited entry are checked, for the session's user", async () => {
    await createTransaction(valid);
    await updateTransaction(id, valid);
    expect(vi.mocked(alertAfterSave).mock.calls).toEqual([
      [user.userId, { id }],
      [user.userId, { id }],
    ]);
  });

  test("a refused, missing or failed save, or a delete, checks nothing", async () => {
    vi.mocked(data.createTransaction).mockResolvedValue({ error: "category" });
    await createTransaction(valid);
    vi.mocked(data.updateTransaction).mockResolvedValue(null);
    await updateTransaction(id, valid);
    vi.mocked(data.createTransaction).mockRejectedValue(dbError());
    await createTransaction(valid);
    await redirectOf(deleteTransaction(id));
    expect(alertAfterSave).not.toHaveBeenCalled();
  });
});
