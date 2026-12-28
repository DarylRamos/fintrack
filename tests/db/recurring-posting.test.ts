import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { getAccount } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { createRule as createOrRefuse, getRule, listDueRules, pauseRule, postRuleEntry, type RuleView } from "@/lib/db/recurring-rules";
import type { PostOutcome } from "@/lib/recurring/posting";
import type { RuleValues } from "@/lib/validation/recurring";

import { accountFor } from "./fixtures";

// The daily posting job's data layer on CI's throwaway Postgres (unit 4.2): postRuleEntry adds one date
// per database transaction, copies the rule into an entry dated the schedule date, moves the rule on, and
// never adds a date twice, even from two runs at once (invariant 8, success criterion 5); listDueRules
// reads due, running rules across users, oldest first, a page at a time; the cross-user test. "Today" is
// passed in, so the dates are fixed. Fresh random user IDs keep it independent of other runs; other files'
// rules may also be due, so listings are filtered to this file's rules. See
// context/feature-specs/phase-4/4.2-daily-recurring-posting.md, Tests.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });
// The rules are made on this day (a start must be today or later), then posted on later days.
const MADE_ON = "2027-01-10";

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

function rule(accountId: string, overrides: Partial<RuleValues> = {}): RuleValues {
  return {
    type: "expense",
    amount: "1800.00",
    currency: "SGD",
    accountId,
    categoryId: null,
    description: "Rent",
    startsOn: "2027-01-31",
    unit: "month",
    count: 1,
    endsKind: "never",
    endsOn: null,
    endsAfter: null,
    ...overrides,
  };
}

async function createRule(userId: string, values: RuleValues): Promise<RuleView> {
  const result = await createOrRefuse(userId, values, MADE_ON);
  if ("error" in result) {
    throw new Error(`The rule was refused: ${result.error}.`);
  }
  return result;
}

async function ruleOf(userId: string, id: string): Promise<RuleView> {
  const found = await getRule(userId, id);
  if (!found) {
    throw new Error("The rule is missing.");
  }
  return found;
}

// Posts a rule's dates until it is no longer due on `today`, as the run does; the outcomes in order.
async function postAll(userId: string, ruleId: string, today: string): Promise<PostOutcome[]> {
  const outcomes: PostOutcome[] = [];
  for (let i = 0; i < 50; i += 1) {
    const outcome = await postRuleEntry(userId, ruleId, today);
    outcomes.push(outcome);
    if (outcome.result !== "added" && outcome.result !== "already-added") {
      break;
    }
  }
  return outcomes;
}

interface EntryRow {
  user_id: string;
  type: string;
  amount: string;
  currency: string;
  occurred_on: string;
  description: string;
  category_id: string | null;
  account_id: string;
  recurring_on: string;
  tags: number;
}

async function entriesOf(ruleId: string): Promise<EntryRow[]> {
  const result = await client.query<EntryRow>(
    `select t.user_id::text, t.type::text, t.amount::text, t.currency, t.occurred_on::text, t.description,
       t.category_id::text, t.account_id::text, t.recurring_on::text,
       (select count(*)::int from transaction_tags tt where tt.transaction_id = t.id) as tags
     from transactions t where t.recurring_rule_id = $1 order by t.recurring_on`,
    [ruleId],
  );
  return result.rows;
}

async function insertLinkedEntry(userId: string, accountId: string, ruleId: string, on: string): Promise<void> {
  await client.query(
    `insert into transactions (user_id, type, amount, currency, occurred_on, description, account_id,
       recurring_rule_id, recurring_on, updated_at)
     values ($1, 'expense', 1800, 'SGD', $4, 'Rent', $2, $3, $4, now())`,
    [userId, accountId, ruleId, on],
  );
}

describe("postRuleEntry adds one date", () => {
  test("the entry copies the rule, is dated the schedule date, has no tags, and the rule moves on", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const category = (await listCategories(userId)).find((c) => c.type === "expense");
    if (!category) {
      throw new Error("No starter expense category.");
    }
    const created = await createRule(userId, rule(accountId, { categoryId: category.id, description: "Rent 4.2" }));

    // Posted late (on 3 Feb), it is still dated 31 Jan.
    expect(await postRuleEntry(userId, created.id, "2027-02-03")).toEqual({
      result: "added",
      nextDueOn: "2027-02-28",
      // Unit 6.3: the entry, for its alerts.
      entry: {
        id: expect.any(String),
        type: "expense",
        amount: "1800.00",
        currency: "SGD",
        occurredOn: "2027-01-31",
        description: "Rent 4.2",
        categoryId: category.id,
      },
    });
    expect(await entriesOf(created.id)).toEqual([
      {
        user_id: userId,
        type: "expense",
        amount: "1800.0000",
        currency: "SGD",
        occurred_on: "2027-01-31",
        description: "Rent 4.2",
        category_id: category.id,
        account_id: accountId,
        recurring_on: "2027-01-31",
        tags: 0,
      },
    ]);
    expect(await ruleOf(userId, created.id)).toMatchObject({
      postedCount: 1,
      lastPostedOn: "2027-01-31",
      nextDueOn: "2027-02-28",
      status: "active",
    });
    expect((await getAccount(userId, accountId))?.balance).toBe("-1800.00");
  });

  test("a rule due after today, a paused one and an ended one are left alone", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const future = await createRule(userId, rule(accountId));
    expect(await postRuleEntry(userId, future.id, "2027-01-30")).toEqual({ result: "not-due" });

    const paused = await createRule(userId, rule(accountId));
    await pauseRule(userId, paused.id);
    expect(await postRuleEntry(userId, paused.id, "2027-02-03")).toEqual({ result: "not-due" });

    const once = await createRule(userId, rule(accountId, { endsKind: "after", endsAfter: 1 }));
    expect(await postAll(userId, once.id, "2027-06-30")).toEqual([
      { result: "added", nextDueOn: null, entry: expect.any(Object) },
      { result: "not-due" },
    ]);
    expect(await ruleOf(userId, once.id)).toMatchObject({ postedCount: 1, nextDueOn: null, status: "ended" });
    for (const id of [future.id, paused.id]) {
      expect(await entriesOf(id)).toEqual([]);
    }
  });

  test("a rule on an archived account is paused instead", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId));
    // Archived without the app's archive (which already pauses its rules), to reach the safety net.
    await client.query("update accounts set archived_at = now() where id = $1", [accountId]);
    try {
      expect(await postRuleEntry(userId, created.id, "2027-02-03")).toEqual({ result: "paused" });
      expect(await ruleOf(userId, created.id)).toMatchObject({ paused: true, postedCount: 0 });
      expect(await entriesOf(created.id)).toEqual([]);
    } finally {
      await client.query("update accounts set archived_at = null where id = $1", [accountId]);
    }
  });
});

describe("catch-up and endings (Question A)", () => {
  test("a monthly rule on the 31st that missed three months adds 31 Jan, 28 Feb and 31 Mar", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId));
    const outcomes = await postAll(userId, created.id, "2027-04-15");
    expect(outcomes.map((o) => o.result)).toEqual(["added", "added", "added", "not-due"]);
    expect((await entriesOf(created.id)).map((e) => e.occurred_on)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(await ruleOf(userId, created.id)).toMatchObject({ postedCount: 3, lastPostedOn: "2027-03-31", nextDueOn: "2027-04-30" });
  });

  test("after N times ends at N; an end date ends on its last date", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const limited = await createRule(userId, rule(accountId, { endsKind: "after", endsAfter: 2 }));
    const dated = await createRule(userId, rule(accountId, { endsKind: "on", endsOn: "2027-03-30" }));
    await postAll(userId, limited.id, "2027-12-31");
    await postAll(userId, dated.id, "2027-12-31");
    expect((await entriesOf(limited.id)).map((e) => e.occurred_on)).toEqual(["2027-01-31", "2027-02-28"]);
    expect(await ruleOf(userId, limited.id)).toMatchObject({ postedCount: 2, nextDueOn: null, status: "ended" });
    expect((await entriesOf(dated.id)).map((e) => e.occurred_on)).toEqual(["2027-01-31", "2027-02-28"]);
    expect(await ruleOf(userId, dated.id)).toMatchObject({ postedCount: 2, nextDueOn: null, status: "ended" });
  });
});

describe("one entry per date (invariant 8, success criterion 5)", () => {
  test("posting again after the date was added does nothing", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId));
    await postRuleEntry(userId, created.id, "2027-01-31");
    expect(await postRuleEntry(userId, created.id, "2027-01-31")).toEqual({ result: "not-due" });
    expect(await entriesOf(created.id)).toHaveLength(1);
  });

  test("two runs at once add one entry per date", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId));
    const [first, second] = await Promise.all([
      postAll(userId, created.id, "2027-03-31"),
      postAll(userId, created.id, "2027-03-31"),
    ]);
    const added = [...first, ...second].filter((o) => o.result === "added");
    expect(added).toHaveLength(3);
    expect((await entriesOf(created.id)).map((e) => e.occurred_on)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(await ruleOf(userId, created.id)).toMatchObject({ postedCount: 3, nextDueOn: "2027-04-30" });
  });

  test("an entry already there counts as already added, and the rule still moves on", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId));
    await insertLinkedEntry(userId, accountId, created.id, "2027-01-31");
    expect(await postRuleEntry(userId, created.id, "2027-01-31")).toEqual({
      result: "already-added",
      nextDueOn: "2027-02-28",
    });
    expect(await entriesOf(created.id)).toHaveLength(1);
    expect(await ruleOf(userId, created.id)).toMatchObject({ postedCount: 0, nextDueOn: "2027-02-28" });
  });
});

describe("listDueRules", () => {
  test("due, running rules across users, oldest first, then by ID, a page at a time", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const accountA = await accountFor(userA, "SGD");
    const accountB = await accountFor(userB, "SGD");
    const a1 = await createRule(userA, rule(accountA, { startsOn: "2027-01-20" }));
    const a2 = await createRule(userA, rule(accountA, { startsOn: "2027-01-31" }));
    const b1 = await createRule(userB, rule(accountB, { startsOn: "2027-01-20" }));
    const paused = await createRule(userB, rule(accountB, { startsOn: "2027-01-15" }));
    await pauseRule(userB, paused.id);
    const later = await createRule(userA, rule(accountA, { startsOn: "2027-02-01" }));
    const ours = new Set([a1.id, a2.id, b1.id, paused.id, later.id]);

    const due = (await listDueRules("2027-01-31", null, 10_000)).filter((r) => ours.has(r.id));
    const firstTwo = [a1, b1].sort((x, y) => (x.id < y.id ? -1 : 1));
    expect(due).toEqual([
      { id: firstTwo[0].id, userId: firstTwo[0] === a1 ? userA : userB, nextDueOn: "2027-01-20" },
      { id: firstTwo[1].id, userId: firstTwo[1] === a1 ? userA : userB, nextDueOn: "2027-01-20" },
      { id: a2.id, userId: userA, nextDueOn: "2027-01-31" },
    ]);

    // From a cursor at the first of them, the rest follow in the same order.
    const after = (await listDueRules("2027-01-31", { nextDueOn: "2027-01-20", id: firstTwo[0].id }, 10_000)).filter((r) =>
      ours.has(r.id),
    );
    expect(after.map((r) => r.id)).toEqual([firstTwo[1].id, a2.id]);
    expect(await listDueRules("2027-01-31", null, 1)).toHaveLength(1);
  });
});

describe("cross-user (success criterion 9)", () => {
  test("another user's ID adds nothing and changes nothing", async () => {
    const owner = randomUUID();
    const other = randomUUID();
    const accountId = await accountFor(owner, "SGD");
    await accountFor(other, "SGD");
    const created = await createRule(owner, rule(accountId));
    expect(await postRuleEntry(other, created.id, "2027-02-03")).toEqual({ result: "not-due" });
    expect(await entriesOf(created.id)).toEqual([]);
    expect(await ruleOf(owner, created.id)).toMatchObject({ postedCount: 0, nextDueOn: "2027-01-31" });

    await postRuleEntry(owner, created.id, "2027-02-03");
    const [entry] = await entriesOf(created.id);
    expect(entry).toMatchObject({ user_id: owner, account_id: accountId });
  });
});
