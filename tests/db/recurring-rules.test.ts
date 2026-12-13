import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { createAccount, deleteAccount, setAccountArchived } from "@/lib/db/accounts";
import {
  createRule as createOrRefuse,
  deleteRule,
  getRule,
  listRules,
  pauseRule,
  resumeRule,
  type RuleView,
  updateRule,
} from "@/lib/db/recurring-rules";
import { getTransaction } from "@/lib/db/transactions";
import type { CurrencyCode } from "@/lib/money/currencies";
import type { RuleValues } from "@/lib/validation/recurring";

import { accountFor, insertAccount } from "./fixtures";

// Recurring rules on CI's throwaway Postgres (unit 4.1a): the data layer (add, list order, edit, pause,
// resume, delete), the 50-rule limit, the cross-user test (success criterion 9), deleting an account with
// rules, and the table's own guards in raw SQL (pg). "Today" is passed in, so the dates are fixed. Fresh
// random user IDs keep it independent of other runs. See context/feature-specs/phase-4/4.1a-recurring-rules.md,
// Tests.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });
const TODAY = "2027-01-10";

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

async function createRule(userId: string, values: RuleValues, today = TODAY): Promise<RuleView> {
  const result = await createOrRefuse(userId, values, today);
  if ("error" in result) {
    throw new Error(`The rule was refused: ${result.error}.`);
  }
  return result;
}

async function newAccount(userId: string, name: string, currency: CurrencyCode = "SGD"): Promise<string> {
  const created = await createAccount(userId, { name, kind: "bank", currency, openingBalance: "0" });
  if ("error" in created) {
    throw new Error("The account was refused.");
  }
  return created.id;
}

// A transaction linked to a rule, as unit 4.2's job will add it.
async function insertLinkedEntry(userId: string, accountId: string, ruleId: string, on: string): Promise<string> {
  const result = await client.query<{ id: string }>(
    `insert into transactions (user_id, type, amount, currency, occurred_on, description, account_id,
       recurring_rule_id, recurring_on, updated_at)
     values ($1, 'expense', 1800, 'SGD', $4, 'Rent', $2, $3, $4, now()) returning id::text as id`,
    [userId, accountId, ruleId, on],
  );
  return result.rows[0].id;
}

describe("add and read", () => {
  test("a new rule reads back with its next date and nothing posted", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId, { endsKind: "after", endsAfter: 12 }));
    expect(created).toMatchObject({
      type: "expense",
      amount: "1800.00",
      currency: "SGD",
      description: "Rent",
      category: null,
      account: { id: accountId, archived: false },
      unit: "month",
      count: 1,
      startsOn: "2027-01-31",
      endsOn: null,
      occurrenceLimit: 12,
      postedCount: 0,
      lastPostedOn: null,
      nextDueOn: "2027-01-31",
      paused: false,
      status: "active",
    });
    expect(await getRule(userId, created.id)).toEqual(created);
    const { rows } = await client.query("select count(*)::int as n from transactions where user_id = $1", [userId]);
    expect(rows[0].n).toBe(0);
  });

  test("a start of today is due today; JPY keeps no decimals", async () => {
    const userId = randomUUID();
    const yen = await accountFor(userId, "JPY");
    const created = await createRule(userId, rule(yen, { currency: "JPY", amount: "5000", startsOn: TODAY, unit: "week" }));
    expect(created).toMatchObject({ amount: "5000", nextDueOn: TODAY });
  });

  test("the list: active by next date, then paused, then ended", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const later = await createRule(userId, rule(accountId, { description: "Later", startsOn: "2027-03-01" }));
    const sooner = await createRule(userId, rule(accountId, { description: "sooner", startsOn: "2027-02-01" }));
    const pausedOne = await createRule(userId, rule(accountId, { description: "Paused", startsOn: "2027-01-15" }));
    await pauseRule(userId, pausedOne.id);
    // An ended rule: its limit is reached (as unit 4.2 leaves it).
    const ended = await createRule(userId, rule(accountId, { description: "Ended", endsKind: "after", endsAfter: 1 }));
    await client.query("update recurring_rules set posted_count = 1, last_posted_on = starts_on, next_due_on = null where id = $1", [
      ended.id,
    ]);
    expect((await listRules(userId)).map((r) => [r.description, r.status])).toEqual([
      ["sooner", "active"],
      ["Later", "active"],
      ["Paused", "paused"],
      ["Ended", "ended"],
    ]);
    expect(later.nextDueOn).toBe("2027-03-01");
    expect(sooner.nextDueOn).toBe("2027-02-01");
  });

  test("an archived account, another currency's account and another type's category are refused", async () => {
    const userId = randomUUID();
    const accountId = await newAccount(userId, "Old");
    await setAccountArchived(userId, accountId, true);
    expect(await createOrRefuse(userId, rule(accountId), TODAY)).toEqual({ error: "account" });
    const peso = await accountFor(userId, "PHP");
    expect(await createOrRefuse(userId, rule(peso), TODAY)).toEqual({ error: "account" });
    const sgd = await accountFor(userId, "SGD");
    const { rows } = await client.query<{ id: string }>(
      "insert into categories (user_id, type, name, updated_at) values ($1, 'income', 'Salary', now()) returning id::text as id",
      [userId],
    );
    expect(await createOrRefuse(userId, rule(sgd, { categoryId: rows[0].id }), TODAY)).toEqual({ error: "category" });
    expect(await listRules(userId)).toEqual([]);
  });

  test("the 51st rule is refused", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    await client.query(
      `insert into recurring_rules (user_id, type, amount, currency, account_id, description, interval_unit,
         interval_count, starts_on, next_due_on, updated_at)
       select $1, 'expense', 1, 'SGD', $2, 'Bulk ' || n, 'month', 1, '2027-02-01', '2027-02-01', now()
       from generate_series(1, 50) as n`,
      [userId, accountId],
    );
    expect(await createOrRefuse(userId, rule(accountId), TODAY)).toEqual({ error: "limit" });
  });
});

describe("edit", () => {
  test("changing only the amount, description or account keeps the next date", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const other = await newAccount(userId, "Bank");
    const created = await createRule(userId, rule(accountId, { startsOn: "2027-01-31" }));
    // A later "today" would move the next date if it were worked out again.
    const updated = await updateRule(userId, created.id, rule(other, { amount: "1900.00", description: "Rent 2027" }), "2027-02-05");
    expect(updated).toMatchObject({ amount: "1900.00", description: "Rent 2027", account: { id: other }, nextDueOn: "2027-01-31" });
  });

  test("changing the repeat, start or end works the next date out again from today", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId, { startsOn: "2027-01-12" }));
    expect(await updateRule(userId, created.id, rule(accountId, { startsOn: "2027-01-12", unit: "week" }), "2027-01-20")).toMatchObject({
      nextDueOn: "2027-01-26",
    });
    expect(
      await updateRule(userId, created.id, rule(accountId, { startsOn: "2027-01-12", unit: "week", endsKind: "on", endsOn: "2027-01-25" }), "2027-01-20"),
    ).toMatchObject({ nextDueOn: null, status: "ended" });
  });

  test("an unchanged older start is kept; a changed start before today is refused", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId, { startsOn: "2027-01-12" }));
    expect(await updateRule(userId, created.id, rule(accountId, { startsOn: "2027-01-12", amount: "1.00" }), "2027-03-01")).toMatchObject({
      startsOn: "2027-01-12",
    });
    expect(await updateRule(userId, created.id, rule(accountId, { startsOn: "2027-02-01" }), "2027-03-01")).toEqual({
      error: "starts-on",
    });
  });

  test("a limit below the entries already added is refused", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId, { endsKind: "after", endsAfter: 12 }));
    await client.query("update recurring_rules set posted_count = 3, last_posted_on = '2027-03-31' where id = $1", [created.id]);
    expect(await updateRule(userId, created.id, rule(accountId, { endsKind: "after", endsAfter: 2 }), TODAY)).toEqual({
      error: "occurrence-limit",
    });
    expect(await updateRule(userId, created.id, rule(accountId, { endsKind: "after", endsAfter: 3 }), TODAY)).toMatchObject({
      occurrenceLimit: 3,
      nextDueOn: null,
      status: "ended",
    });
  });

  test("a rule may keep its own archived account, but can't move to another archived one", async () => {
    const userId = randomUUID();
    const first = await newAccount(userId, "First");
    const second = await newAccount(userId, "Second");
    const created = await createRule(userId, rule(first));
    await setAccountArchived(userId, first, true);
    expect(await updateRule(userId, created.id, rule(first, { amount: "2.00" }), TODAY)).toMatchObject({ amount: "2.00" });
    await setAccountArchived(userId, second, true);
    await setAccountArchived(userId, first, false);
    expect(await updateRule(userId, created.id, rule(second), TODAY)).toEqual({ error: "account" });
    expect(await getRule(userId, created.id)).toMatchObject({ account: { id: first }, amount: "2.00" });
  });
});

describe("pause and resume (Question C)", () => {
  test("pausing keeps the next date; resuming skips the missed dates", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId, { startsOn: "2027-01-15", unit: "week" }));
    expect(await pauseRule(userId, created.id)).toBe(true);
    expect(await pauseRule(userId, created.id)).toBe(true);
    expect(await getRule(userId, created.id)).toMatchObject({ paused: true, status: "paused", nextDueOn: "2027-01-15" });
    const resumed = await resumeRule(userId, created.id, "2027-02-10");
    expect(resumed).toMatchObject({ paused: false, status: "active", nextDueOn: "2027-02-12" });
    // Resuming an active rule changes nothing.
    expect(await resumeRule(userId, created.id, "2027-03-01")).toEqual(resumed);
  });

  test("a paused rule's account must be active to resume", async () => {
    const userId = randomUUID();
    const accountId = await newAccount(userId, "Card");
    const created = await createRule(userId, rule(accountId));
    await pauseRule(userId, created.id);
    await setAccountArchived(userId, accountId, true);
    expect(await resumeRule(userId, created.id, TODAY)).toEqual({ error: "account-archived" });
    expect(await getRule(userId, created.id)).toMatchObject({ paused: true });
  });
});

describe("delete", () => {
  test("the entries a rule added stay, unlinked", async () => {
    const userId = randomUUID();
    const accountId = await accountFor(userId, "SGD");
    const created = await createRule(userId, rule(accountId));
    const entry = await insertLinkedEntry(userId, accountId, created.id, "2027-01-31");
    expect(await deleteRule(userId, created.id)).toBe(true);
    expect(await getRule(userId, created.id)).toBeNull();
    expect(await getTransaction(userId, entry)).not.toBeNull();
    const { rows } = await client.query("select recurring_rule_id from transactions where id = $1", [entry]);
    expect(rows[0].recurring_rule_id).toBeNull();
    expect(await deleteRule(userId, created.id)).toBe(false);
  });

  test("an account with rules can't be deleted until they are gone (until unit 4.1b)", async () => {
    const userId = randomUUID();
    const accountId = await newAccount(userId, "Savings");
    const created = await createRule(userId, rule(accountId));
    expect(await deleteAccount(userId, accountId, { deleteHistory: false, confirmName: null })).toBe("has-rules");
    await setAccountArchived(userId, accountId, true);
    expect(await deleteAccount(userId, accountId, { deleteHistory: true, confirmName: "Savings" })).toBe("has-rules");
    expect(await getRule(userId, created.id)).not.toBeNull();
    await deleteRule(userId, created.id);
    expect(await deleteAccount(userId, accountId, { deleteHistory: true, confirmName: "Savings" })).not.toBe("has-rules");
  });
});

describe("one user never sees, changes or deletes another user's rules", () => {
  test("user B can't reach user A's rule in any way", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    const aAccount = await accountFor(userA, "SGD");
    const mine = await createRule(userA, rule(aAccount, { description: "A's secret rent" }));
    const bAccount = await accountFor(userB, "SGD");

    expect(await listRules(userB)).toEqual([]);
    expect(await getRule(userB, mine.id)).toBeNull();
    expect(await updateRule(userB, mine.id, rule(bAccount), TODAY)).toBeNull();
    expect(await pauseRule(userB, mine.id)).toBe(false);
    expect(await resumeRule(userB, mine.id, TODAY)).toBeNull();
    expect(await deleteRule(userB, mine.id)).toBe(false);
    // B can't put a rule on A's account.
    expect(await createOrRefuse(userB, rule(aAccount), TODAY)).toEqual({ error: "account" });

    expect(await getRule(userA, mine.id)).toEqual(mine);
  });
});

describe("the database's own guards", () => {
  async function insertRule(userId: string, accountId: string, columns: Record<string, unknown> = {}) {
    const values = {
      type: "expense",
      amount: 1,
      currency: "SGD",
      description: "x",
      interval_unit: "month",
      interval_count: 1,
      starts_on: "2027-02-01",
      ...columns,
    };
    const names = Object.keys(values);
    const params = names.map((_, i) => `$${i + 3}`);
    return client.query<{ id: string }>(
      `insert into recurring_rules (user_id, account_id, ${names.join(", ")}, updated_at)
       values ($1, $2, ${params.join(", ")}, now()) returning id::text as id`,
      [userId, accountId, ...Object.values(values)],
    );
  }

  const check = (constraint: string) => ({ code: "23514", constraint });

  test("a rule can't point at another user's account, or one in another currency", async () => {
    const userA = randomUUID();
    const aAccount = await insertAccount(client, userA);
    const key = { code: "23503", constraint: "recurring_rules_account_id_user_id_currency_fkey" };
    await expect(insertRule(randomUUID(), aAccount)).rejects.toMatchObject(key);
    await expect(insertRule(userA, aAccount, { currency: "PHP" })).rejects.toMatchObject(key);
  });

  test("an account with rules can't be deleted, nor its currency changed", async () => {
    const userId = randomUUID();
    const accountId = await insertAccount(client, userId);
    await insertRule(userId, accountId);
    const key = { code: "23503", constraint: "recurring_rules_account_id_user_id_currency_fkey" };
    await expect(client.query("delete from accounts where id = $1", [accountId])).rejects.toMatchObject(key);
    await expect(client.query("update accounts set currency = 'PHP' where id = $1", [accountId])).rejects.toMatchObject(key);
  });

  test("amount, currency, description, count, limit, end and next date are checked", async () => {
    const userId = randomUUID();
    const accountId = await insertAccount(client, userId);
    const cases: [Record<string, unknown>, string][] = [
      [{ amount: 0 }, "recurring_rules_amount_range"],
      [{ amount: "1000000000000" }, "recurring_rules_amount_range"],
      [{ description: "  " }, "recurring_rules_description_not_blank"],
      [{ interval_count: 0 }, "recurring_rules_interval_count_range"],
      [{ interval_count: 100 }, "recurring_rules_interval_count_range"],
      [{ ends_on: "2027-01-31" }, "recurring_rules_ends_on_after_start"],
      [{ occurrence_limit: 0 }, "recurring_rules_occurrence_limit_range"],
      [{ occurrence_limit: 1000 }, "recurring_rules_occurrence_limit_range"],
      [{ ends_on: "2027-12-31", occurrence_limit: 5 }, "recurring_rules_one_end"],
      [{ posted_count: -1 }, "recurring_rules_posted_count_range"],
      [{ occurrence_limit: 2, posted_count: 3 }, "recurring_rules_posted_count_range"],
      [{ next_due_on: "2027-01-31" }, "recurring_rules_next_due_on_in_range"],
      [{ ends_on: "2027-03-01", next_due_on: "2027-03-02" }, "recurring_rules_next_due_on_in_range"],
    ];
    for (const [columns, constraint] of cases) {
      await expect(insertRule(userId, accountId, columns), constraint).rejects.toMatchObject(check(constraint));
    }
    // A lowercase currency fails the format check before any key is looked up.
    await expect(insertRule(userId, accountId, { currency: "sgd" })).rejects.toMatchObject({ code: "23514" });
  });

  test("an entry is linked to one rule date at most, to its own user's rule, and never as a transfer's", async () => {
    const userId = randomUUID();
    const accountId = await insertAccount(client, userId);
    const { rows } = await insertRule(userId, accountId);
    const ruleId = rows[0].id;
    await insertLinkedEntry(userId, accountId, ruleId, "2027-02-01");
    await expect(insertLinkedEntry(userId, accountId, ruleId, "2027-02-01")).rejects.toMatchObject({
      code: "23505",
      constraint: "transactions_recurring_rule_id_recurring_on_key",
    });
    await expect(
      client.query(
        `insert into transactions (user_id, type, amount, currency, occurred_on, description, account_id, recurring_rule_id, updated_at)
         values ($1, 'expense', 1, 'SGD', '2027-02-01', 'x', $2, $3, now())`,
        [userId, accountId, ruleId],
      ),
    ).rejects.toMatchObject(check("transactions_recurring_on_present"));
    const otherUser = randomUUID();
    const otherAccount = await insertAccount(client, otherUser);
    await expect(insertLinkedEntry(otherUser, otherAccount, ruleId, "2027-03-01")).rejects.toMatchObject({
      code: "23503",
      constraint: "transactions_recurring_rule_id_user_id_fkey",
    });
    // A rule with linked entries can't be deleted directly; the data layer unlinks them first.
    await expect(client.query("delete from recurring_rules where id = $1", [ruleId])).rejects.toMatchObject({
      code: "23503",
      constraint: "transactions_recurring_rule_id_user_id_fkey",
    });
  });

  test("the table has row-level security on", async () => {
    const { rows } = await client.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where relname = 'recurring_rules'",
    );
    expect(rows[0].relrowsecurity).toBe(true);
  });
});
