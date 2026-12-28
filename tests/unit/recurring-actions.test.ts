import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// The session helper, the data layer and Next's redirect are mocked, so no database is touched and
// `server-only` is never loaded. See context/feature-specs/phase-4/4.1a-recurring-rules.md, Server Actions.
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
vi.mock("@/lib/db/recurring-rules", () => ({
  createRule: vi.fn(),
  updateRule: vi.fn(),
  getRule: vi.fn(),
  pauseRule: vi.fn(),
  resumeRule: vi.fn(),
  deleteRule: vi.fn(),
  postRuleEntry: vi.fn(),
}));
// Unit 6.3: the alerts an entry added today calls for.
vi.mock("@/lib/notifications/raise", () => ({ alertAfterSave: vi.fn() }));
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

import {
  createRecurringRule,
  deleteRecurringRule,
  pauseRecurringRule,
  resumeRecurringRule,
  updateRecurringRule,
} from "@/app/(app)/transactions/recurring/actions";
import { getSignedInUser } from "@/lib/auth/session";
import * as data from "@/lib/db/recurring-rules";
import type { RuleView } from "@/lib/db/recurring-rules";
import { alertAfterSave } from "@/lib/notifications/raise";
import type { SavedEntry } from "@/lib/notifications/rules";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };
const id = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";
const accountId = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const valid = {
  type: "expense",
  amount: "1800",
  currency: "SGD",
  accountId,
  description: "Secret rent 9f2c",
  startsOn: "2027-01-10",
  unit: "month",
  count: "1",
  endsKind: "never",
};
const saved = { id, postedCount: 3, paused: false, nextDueOn: "2027-01-31" } as RuleView;
// A rule due today (2027-01-10 in Singapore), whose entry the action adds at once (unit 4.2, Question C).
const dueToday = { ...saved, nextDueOn: "2027-01-10" } as RuleView;

const entry: SavedEntry = {
  id: "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f",
  type: "expense",
  amount: "1800.00",
  currency: "SGD",
  occurredOn: "2027-01-10",
  description: "Secret rent 9f2c",
  categoryId: null,
};

interface ErrorShape {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

function err(result: object): ErrorShape | undefined {
  return "error" in result ? (result.error as ErrorShape) : undefined;
}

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
  return Object.assign(new Error("insert failed for Secret rent 9f2c 1800.00 owner@example.com"), {
    name: "PrismaClientKnownRequestError",
    code: "P1001",
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 04:00 UTC is 12:00 in Singapore, the app's time zone (Question D).
  vi.setSystemTime(new Date("2027-01-10T04:00:00.000Z"));
  vi.mocked(getSignedInUser).mockReset().mockResolvedValue(user);
  for (const fn of Object.values(data)) {
    if (typeof fn === "function" && "mockReset" in fn) {
      (fn as ReturnType<typeof vi.fn>).mockReset();
    }
  }
  vi.mocked(alertAfterSave).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("every action needs a session", () => {
  test("signed out", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    for (const result of [
      await createRecurringRule(valid),
      await updateRecurringRule(id, valid),
      await pauseRecurringRule(id),
      await resumeRecurringRule(id),
      await deleteRecurringRule(id),
    ]) {
      expect(err(result)?.code).toBe("NOT_SIGNED_IN");
    }
    expect(data.createRule).not.toHaveBeenCalled();
    expect(data.deleteRule).not.toHaveBeenCalled();
  });
});

describe("createRecurringRule", () => {
  test("saves with the session's user and Singapore's today", async () => {
    vi.mocked(data.createRule).mockResolvedValue(saved);
    expect(await createRecurringRule({ ...valid, userId: "someone-else" })).toEqual({ data: { id, postedToday: false } });
    expect(data.postRuleEntry).not.toHaveBeenCalled();
    expect(data.createRule).toHaveBeenCalledWith(
      user.userId,
      expect.objectContaining({ amount: "1800.00", count: 1, endsOn: null, endsAfter: null }),
      "2027-01-10",
    );
    expect(vi.mocked(data.createRule).mock.calls[0][1]).not.toHaveProperty("userId");
  });

  test("invalid input never reaches the data layer", async () => {
    const result = await createRecurringRule({ ...valid, startsOn: "2027-01-09", count: "0", unit: "day" });
    expect(err(result)?.code).toBe("INVALID_INPUT");
    expect(Object.keys(err(result)?.fieldErrors ?? {}).sort()).toEqual(["count", "startsOn"]);
    expect(data.createRule).not.toHaveBeenCalled();
  });

  test("refusals become field or form messages", async () => {
    vi.mocked(data.createRule).mockResolvedValueOnce({ error: "account" });
    expect(err(await createRecurringRule(valid))?.fieldErrors).toHaveProperty("accountId");
    vi.mocked(data.createRule).mockResolvedValueOnce({ error: "category" });
    expect(err(await createRecurringRule(valid))?.fieldErrors).toHaveProperty("categoryId");
    vi.mocked(data.createRule).mockResolvedValueOnce({ error: "limit" });
    const limit = await createRecurringRule(valid);
    expect(err(limit)?.message).toBe("You can have up to 50 recurring transactions.");
    expect(err(limit)?.fieldErrors).toBeUndefined();
    vi.mocked(data.createRule).mockResolvedValueOnce({ error: "account-archived" });
    expect(err(await createRecurringRule(valid))?.code).toBe("ACCOUNT_ARCHIVED");
  });

  test("a database failure is logged without values", async () => {
    vi.mocked(data.createRule).mockRejectedValue(dbError());
    expect(err(await createRecurringRule(valid))?.code).toBe("SAVE_FAILED");
    expect(console.error).toHaveBeenCalled();
    expect(logged()).not.toMatch(/Secret|1800|owner@|9f2c/);
  });
});

describe("updateRecurringRule", () => {
  test("a bad ID is not found", async () => {
    expect(err(await updateRecurringRule("nope", valid))?.code).toBe("NOT_FOUND");
    expect(data.updateRule).not.toHaveBeenCalled();
  });

  test("an older start passes to the data layer, which compares it with the saved one", async () => {
    vi.mocked(data.updateRule).mockResolvedValue(saved);
    expect(await updateRecurringRule(id, { ...valid, startsOn: "2026-06-15" })).toEqual({
      data: { id, postedToday: false },
    });
    expect(data.updateRule).toHaveBeenCalledWith(user.userId, id, expect.objectContaining({ startsOn: "2026-06-15" }), "2027-01-10");
  });

  test("missing, a changed past start, and a limit below the entries added", async () => {
    vi.mocked(data.updateRule).mockResolvedValueOnce(null);
    expect(err(await updateRecurringRule(id, valid))?.code).toBe("NOT_FOUND");
    vi.mocked(data.updateRule).mockResolvedValueOnce({ error: "starts-on" });
    expect(err(await updateRecurringRule(id, valid))?.fieldErrors).toEqual({ startsOn: ["Choose today or a later date."] });
    vi.mocked(data.updateRule).mockResolvedValueOnce({ error: "occurrence-limit" });
    vi.mocked(data.getRule).mockResolvedValueOnce(saved);
    expect(err(await updateRecurringRule(id, { ...valid, endsKind: "after", endsAfter: "2" }))?.fieldErrors).toEqual({
      endsAfter: ["It has already added 3 entries."],
    });
  });

  test("a database failure is logged without values", async () => {
    vi.mocked(data.updateRule).mockRejectedValue(dbError());
    expect(err(await updateRecurringRule(id, valid))?.code).toBe("SAVE_FAILED");
    expect(logged()).not.toMatch(/Secret|1800|owner@|9f2c/);
  });
});

describe("pause and resume", () => {
  test("pause", async () => {
    vi.mocked(data.pauseRule).mockResolvedValueOnce(true);
    expect(await pauseRecurringRule(id)).toEqual({ data: { nextDueOn: null, postedToday: false } });
    expect(data.pauseRule).toHaveBeenCalledWith(user.userId, id);
    vi.mocked(data.pauseRule).mockResolvedValueOnce(false);
    expect(err(await pauseRecurringRule(id))?.code).toBe("NOT_FOUND");
  });

  test("resume returns the next date from today", async () => {
    vi.mocked(data.resumeRule).mockResolvedValueOnce({ ...saved, nextDueOn: "2027-02-01" });
    expect(await resumeRecurringRule(id)).toEqual({ data: { nextDueOn: "2027-02-01", postedToday: false } });
    expect(data.resumeRule).toHaveBeenCalledWith(user.userId, id, "2027-01-10");
    vi.mocked(data.resumeRule).mockResolvedValueOnce({ error: "account-archived" });
    expect(err(await resumeRecurringRule(id))?.code).toBe("ACCOUNT_ARCHIVED");
    vi.mocked(data.resumeRule).mockResolvedValueOnce(null);
    expect(err(await resumeRecurringRule(id))?.code).toBe("NOT_FOUND");
  });
});

describe("deleteRecurringRule", () => {
  test("redirects with a done value", async () => {
    vi.mocked(data.deleteRule).mockResolvedValue(true);
    expect(await redirectOf(deleteRecurringRule(id))).toBe("/transactions/recurring?done=deleted");
    expect(data.deleteRule).toHaveBeenCalledWith(user.userId, id);
  });

  test("missing and failed", async () => {
    vi.mocked(data.deleteRule).mockResolvedValueOnce(false);
    expect(err(await deleteRecurringRule(id))?.code).toBe("NOT_FOUND");
    vi.mocked(data.deleteRule).mockRejectedValueOnce(dbError());
    expect(err(await deleteRecurringRule(id))?.code).toBe("DELETE_FAILED");
    expect(logged()).not.toMatch(/Secret|1800|owner@|9f2c/);
  });
});

describe("a rule due today gets today's entry at once (unit 4.2, Question C)", () => {
  test("adding a rule that starts today adds its entry", async () => {
    vi.mocked(data.createRule).mockResolvedValue(dueToday);
    vi.mocked(data.postRuleEntry).mockResolvedValue({ result: "added", nextDueOn: "2027-02-10", entry });
    expect(await createRecurringRule({ ...valid, startsOn: "2027-01-10" })).toEqual({ data: { id, postedToday: true } });
    expect(data.postRuleEntry).toHaveBeenCalledWith(user.userId, id, "2027-01-10");
  });

  test("an edit that makes it due today adds its entry", async () => {
    vi.mocked(data.updateRule).mockResolvedValue(dueToday);
    vi.mocked(data.postRuleEntry).mockResolvedValue({ result: "added", nextDueOn: "2027-02-10", entry });
    expect(await updateRecurringRule(id, valid)).toEqual({ data: { id, postedToday: true } });
    expect(data.postRuleEntry).toHaveBeenCalledWith(user.userId, id, "2027-01-10");
  });

  test("resuming on a due day adds the entry and returns the following date", async () => {
    vi.mocked(data.resumeRule).mockResolvedValue(dueToday);
    vi.mocked(data.postRuleEntry).mockResolvedValue({ result: "added", nextDueOn: "2027-02-10", entry });
    expect(await resumeRecurringRule(id)).toEqual({ data: { nextDueOn: "2027-02-10", postedToday: true } });
  });

  test("a paused rule, or one already added, adds nothing", async () => {
    vi.mocked(data.updateRule).mockResolvedValue({ ...dueToday, paused: true });
    expect(await updateRecurringRule(id, valid)).toEqual({ data: { id, postedToday: false } });
    expect(data.postRuleEntry).not.toHaveBeenCalled();
    vi.mocked(data.createRule).mockResolvedValue(dueToday);
    vi.mocked(data.postRuleEntry).mockResolvedValue({ result: "already-added", nextDueOn: "2027-02-10" });
    expect(await createRecurringRule({ ...valid, startsOn: "2027-01-10" })).toEqual({ data: { id, postedToday: false } });
  });

  test("a posting failure keeps the save, and is logged without values", async () => {
    vi.mocked(data.createRule).mockResolvedValue(dueToday);
    vi.mocked(data.postRuleEntry).mockRejectedValue(dbError());
    expect(await createRecurringRule({ ...valid, startsOn: "2027-01-10" })).toEqual({ data: { id, postedToday: false } });
    expect(console.error).toHaveBeenCalled();
    expect(logged()).not.toMatch(/Secret|1800|owner@|9f2c/);
  });
});

describe("alerts (unit 6.3)", () => {
  test("an entry added today is checked, for the session's user; a rule not due today checks nothing", async () => {
    vi.mocked(data.createRule).mockResolvedValue(dueToday);
    vi.mocked(data.updateRule).mockResolvedValue(dueToday);
    vi.mocked(data.resumeRule).mockResolvedValue(dueToday);
    vi.mocked(data.postRuleEntry).mockResolvedValue({ result: "added", nextDueOn: "2027-02-10", entry });
    await createRecurringRule(valid);
    await updateRecurringRule(id, valid);
    await resumeRecurringRule(id);
    expect(vi.mocked(alertAfterSave).mock.calls).toEqual(Array(3).fill([user.userId, entry]));

    vi.mocked(alertAfterSave).mockReset();
    vi.mocked(data.createRule).mockResolvedValue(saved);
    await createRecurringRule(valid);
    vi.mocked(data.createRule).mockResolvedValue(dueToday);
    vi.mocked(data.postRuleEntry).mockResolvedValue({ result: "already-added", nextDueOn: "2027-02-10" });
    await createRecurringRule(valid);
    expect(alertAfterSave).not.toHaveBeenCalled();
  });
});
