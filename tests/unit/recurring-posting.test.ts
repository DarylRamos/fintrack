import { describe, expect, test } from "vitest";

import type { SavedEntry } from "@/lib/notifications/rules";
import {
  type DueCursor,
  type DueRule,
  type PostOutcome,
  postDueEntries,
  RecurringPostingError,
  type PostingStore,
} from "@/lib/recurring/posting";
import { addDays, nextDueDate, type Schedule } from "@/lib/recurring/schedule";

// The daily posting run (unit 4.2) with a fake store that behaves like lib/db/recurring-rules.ts: due
// rules listed oldest first and paged by (date, ID); each post adds one date, unless the key already holds
// it, and moves the rule on. The clock is fixed. See
// context/feature-specs/phase-4/4.2-daily-recurring-posting.md, Tests.

// 16:30 UTC on 9 Jan is 00:30 on 10 Jan in Singapore, the job's usual time.
const NOW = new Date("2027-01-09T16:30:00.000Z");
const TODAY = "2027-01-10";

interface FakeRule {
  id: string;
  userId: string;
  schedule: Schedule;
  limit: number | null;
  posted: number;
  next: string | null;
  paused: boolean;
  archived?: boolean;
  failOn?: string;
}

function entryOf(ruleId: string, occurredOn: string): SavedEntry {
  return {
    id: `${ruleId}:${occurredOn}`,
    type: "expense",
    amount: "1800.00",
    currency: "SGD",
    occurredOn,
    description: "Secret rent",
    categoryId: null,
  };
}

const noAlerts = async () => 0;

class FakeStore implements PostingStore {
  readonly entries = new Set<string>();
  readonly listCalls: (DueCursor | null)[] = [];
  failListing = false;

  constructor(readonly rules: FakeRule[]) {}

  async listDue(today: string, after: DueCursor | null, limit: number): Promise<DueRule[]> {
    this.listCalls.push(after);
    if (this.failListing) {
      throw Object.assign(new Error("connect failed: db.example.internal"), { name: "PrismaClientInitializationError" });
    }
    return this.rules
      .filter((rule) => !rule.paused && rule.next !== null && rule.next <= today)
      .map((rule) => ({ id: rule.id, userId: rule.userId, nextDueOn: rule.next as string }))
      .filter((rule) => after === null || rule.nextDueOn > after.nextDueOn || (rule.nextDueOn === after.nextDueOn && rule.id > after.id))
      .sort((a, b) => (a.nextDueOn === b.nextDueOn ? (a.id < b.id ? -1 : 1) : a.nextDueOn < b.nextDueOn ? -1 : 1))
      .slice(0, limit);
  }

  async post(userId: string, ruleId: string, today: string): Promise<PostOutcome> {
    const rule = this.rules.find((r) => r.id === ruleId && r.userId === userId);
    if (!rule || rule.paused || rule.next === null || rule.next > today) {
      return { result: "not-due" };
    }
    if (rule.archived) {
      rule.paused = true;
      return { result: "paused" };
    }
    if (rule.failOn === rule.next) {
      throw new TypeError("bad value for Secret rent 1800.00");
    }
    const key = `${rule.id}:${rule.next}`;
    const added = !this.entries.has(key);
    this.entries.add(key);
    const date = rule.next;
    rule.posted += added ? 1 : 0;
    rule.next = nextDueDate(rule.schedule, { occurrenceLimit: rule.limit, postedCount: rule.posted, lastPostedOn: date }, date);
    return added
      ? { result: "added", nextDueOn: rule.next, entry: entryOf(rule.id, date) }
      : { result: "already-added", nextDueOn: rule.next };
  }

  datesOf(ruleId: string): string[] {
    return [...this.entries].filter((key) => key.startsWith(`${ruleId}:`)).map((key) => key.slice(ruleId.length + 1)).sort();
  }
}

function monthly(id: string, startsOn: string, overrides: Partial<FakeRule> = {}): FakeRule {
  return {
    id,
    userId: `user-${id}`,
    schedule: { unit: "month", count: 1, startsOn, endsOn: null },
    limit: null,
    posted: 0,
    next: startsOn,
    paused: false,
    ...overrides,
  };
}

const run = (store: PostingStore, extra: Partial<Parameters<typeof postDueEntries>[0]> = {}) =>
  postDueEntries({ store, alert: noAlerts, now: () => NOW, ...extra });

describe("postDueEntries", () => {
  test("nothing due: one listing, all counts zero, today in Singapore", async () => {
    const store = new FakeStore([monthly("a", "2027-01-11")]);
    const { result, errorNames } = await run(store);
    expect(result).toEqual({
      today: TODAY,
      rules: 0,
      added: 0,
      alreadyAdded: 0,
      paused: 0,
      failed: 0,
      alerts: 0,
      alertsFailed: 0,
      more: false,
    });
    expect(errorNames).toEqual([]);
    expect(store.listCalls).toHaveLength(1);
  });

  test("a rule due today gets one entry and moves to its next date", async () => {
    const rule = monthly("a", TODAY);
    const store = new FakeStore([rule]);
    const { result } = await run(store);
    expect(result).toMatchObject({ rules: 1, added: 1 });
    expect(store.datesOf("a")).toEqual([TODAY]);
    expect(rule.next).toBe("2027-02-10");
  });

  test("missed dates are caught up oldest first, each its own date (Question A)", async () => {
    const rule = monthly("a", "2026-10-31");
    const store = new FakeStore([rule]);
    const { result } = await run(store);
    expect(store.datesOf("a")).toEqual(["2026-10-31", "2026-11-30", "2026-12-31"]);
    expect(result).toMatchObject({ rules: 1, added: 3 });
    expect(rule.next).toBe("2027-01-31");
  });

  test("a limit or an end date reached during catch-up ends the rule", async () => {
    const limited = monthly("a", "2026-10-10", { limit: 2 });
    const ending = monthly("b", "2026-10-10", { schedule: { unit: "month", count: 1, startsOn: "2026-10-10", endsOn: "2026-11-30" } });
    const store = new FakeStore([limited, ending]);
    await run(store);
    expect(store.datesOf("a")).toEqual(["2026-10-10", "2026-11-10"]);
    expect(limited.next).toBeNull();
    expect(store.datesOf("b")).toEqual(["2026-10-10", "2026-11-10"]);
    expect(ending.next).toBeNull();
  });

  test("paused rules aren't listed; an archived account's rule is paused and counted", async () => {
    const store = new FakeStore([monthly("a", TODAY, { paused: true }), monthly("b", TODAY, { archived: true })]);
    const { result } = await run(store);
    expect(result).toMatchObject({ rules: 1, added: 0, paused: 1 });
    expect(store.entries.size).toBe(0);
  });

  test("a date already there counts as already added, and the rule still moves on", async () => {
    const rule = monthly("a", TODAY);
    const store = new FakeStore([rule]);
    store.entries.add(`a:${TODAY}`);
    const { result } = await run(store);
    expect(result).toMatchObject({ added: 0, alreadyAdded: 1 });
    expect(rule.next).toBe("2027-02-10");
  });

  test("a repeated run adds nothing (success criterion 5)", async () => {
    const store = new FakeStore([monthly("a", "2026-12-10"), monthly("b", TODAY)]);
    expect((await run(store)).result.added).toBe(3);
    const again = await run(store);
    expect(again.result).toMatchObject({ rules: 0, added: 0, alreadyAdded: 0 });
    expect(store.entries.size).toBe(3);
  });

  test("one rule's error is counted by name, and the others are still posted", async () => {
    const failing = monthly("a", "2026-12-10", { failOn: "2027-01-10" });
    const store = new FakeStore([failing, monthly("b", TODAY)]);
    const { result, errorNames } = await run(store);
    expect(result).toMatchObject({ rules: 2, added: 2, failed: 1 });
    expect(store.datesOf("a")).toEqual(["2026-12-10"]);
    expect(store.datesOf("b")).toEqual([TODAY]);
    expect(failing.next).toBe(TODAY);
    expect(errorNames).toEqual(["TypeError"]);
  });

  test("pages through due rules by date and ID", async () => {
    const rules = Array.from({ length: 5 }, (_, i) => monthly(`r${i}`, TODAY));
    const store = new FakeStore(rules);
    const { result } = await run(store, { pageSize: 2 });
    expect(result).toMatchObject({ rules: 5, added: 5, more: false });
    expect(store.listCalls).toEqual([null, { nextDueOn: TODAY, id: "r1" }, { nextDueOn: TODAY, id: "r3" }]);
  });

  test("the entry limit stops the run with `more`; the next run continues", async () => {
    const store = new FakeStore([monthly("a", "2026-10-10"), monthly("b", TODAY)]);
    const first = await run(store, { maxEntries: 2 });
    expect(first.result).toMatchObject({ added: 2, more: true });
    // Five dates in all: two, two, then the last one.
    expect((await run(store, { maxEntries: 2 })).result).toMatchObject({ added: 2, more: true });
    expect((await run(store, { maxEntries: 2 })).result).toMatchObject({ added: 1, more: false });
    expect(store.datesOf("a")).toEqual(["2026-10-10", "2026-11-10", "2026-12-10", TODAY]);
    expect(store.datesOf("b")).toEqual([TODAY]);
  });

  test("the time budget stops the run with `more`", async () => {
    let clock = NOW.getTime();
    const store = new FakeStore([monthly("a", TODAY), monthly("b", TODAY)]);
    const now = () => {
      const at = new Date(clock);
      clock += 30_000;
      return at;
    };
    const { result } = await postDueEntries({ store, alert: noAlerts, now });
    // Start (today), then one check per rule: 30 s passes, then 60 s is over the 40 s budget.
    expect(result).toMatchObject({ added: 1, more: true });
  });

  test("a run whose clock crosses midnight keeps the date it started on", async () => {
    let calls = 0;
    const store = new FakeStore([monthly("a", "2027-01-11")]);
    const now = () => (calls++ === 0 ? NOW : new Date("2027-01-10T16:30:00.000Z"));
    const { result } = await postDueEntries({ store, alert: noAlerts, now });
    expect(result.today).toBe(TODAY);
    expect(store.entries.size).toBe(0);
  });

  test("a listing failure ends the run with what it did", async () => {
    const store = new FakeStore([monthly("a", TODAY)]);
    store.failListing = true;
    const error = await run(store).then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(RecurringPostingError);
    expect((error as RecurringPostingError).progress).toMatchObject({ today: TODAY, added: 0 });
    expect((error as RecurringPostingError).message).not.toMatch(/example/);
  });

  test("weekly and daily rules catch up too", async () => {
    const daily: FakeRule = { ...monthly("d", addDays(TODAY, -3)), schedule: { unit: "day", count: 1, startsOn: addDays(TODAY, -3), endsOn: null } };
    const store = new FakeStore([daily]);
    await run(store);
    expect(store.datesOf("d")).toEqual(["2027-01-07", "2027-01-08", "2027-01-09", TODAY]);
    expect(daily.next).toBe("2027-01-11");
  });
});

// Unit 6.3: after each rule's dates, its new entries are checked for alerts.
describe("alerts", () => {
  test("each rule's new entries go together, for its own user, at the run's time; none for a date already there", async () => {
    const store = new FakeStore([monthly("a", "2026-12-10"), monthly("b", TODAY), monthly("c", TODAY)]);
    store.entries.add(`c:${TODAY}`);
    const calls: unknown[] = [];
    const alert = async (userId: string, entries: readonly SavedEntry[], now: Date) => {
      calls.push([userId, entries.map((entry) => entry.id), now]);
      return entries.length;
    };
    const { result } = await run(store, { alert });
    expect(calls).toEqual([
      ["user-a", ["a:2026-12-10", `a:${TODAY}`], NOW],
      ["user-b", [`b:${TODAY}`], NOW],
    ]);
    expect(result).toMatchObject({ added: 3, alreadyAdded: 1, alerts: 3, alertsFailed: 0 });
  });

  test("a failed alert neither stops the run nor counts as a failed rule", async () => {
    const store = new FakeStore([monthly("a", TODAY), monthly("b", TODAY)]);
    const alert = async (userId: string) => {
      if (userId === "user-a") {
        throw new TypeError("Secret rent 1800.00");
      }
      return 1;
    };
    expect(await run(store, { alert })).toMatchObject({
      result: { added: 2, failed: 0, alerts: 1, alertsFailed: 1 },
      errorNames: [],
      alertErrorNames: ["TypeError"],
    });
  });

  test("entries added before a later date failed, or before a limit stopped the run, still count", async () => {
    const seen: string[] = [];
    const alert = async (_userId: string, entries: readonly SavedEntry[]) => {
      seen.push(...entries.map((entry) => entry.id));
      return 0;
    };
    await run(new FakeStore([monthly("a", "2026-12-10", { failOn: TODAY })]), { alert });
    await run(new FakeStore([monthly("b", "2026-10-10")]), { alert, maxEntries: 1 });
    expect(seen).toEqual(["a:2026-12-10", "b:2026-10-10"]);
  });
});
