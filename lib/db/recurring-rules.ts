import "server-only";

import { currencyDecimals, isSupportedCurrency } from "@/lib/money/currencies";
import type { DueCursor, DueRule, PostOutcome } from "@/lib/recurring/posting";
import {
  followingDueDate,
  nextDueDate,
  type RecurringUnit,
  ruleStatus,
  type RuleStatus,
  type Schedule,
} from "@/lib/recurring/schedule";
import type { TransactionType } from "@/lib/validation/transaction";
import { type NewTransactionValues, type RepeatValues, RULES_MAX, type RuleValues } from "@/lib/validation/recurring";

import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";
import { createRuleEntry, createScheduledEntry, type TransactionView, unlinkRuleEntries } from "./transactions";

// The only code that touches the `recurring_rules` table (unit 4.1a). Every query filters on `userId`,
// which always comes from the verified session, never from input (invariant 3); single-row reads and
// writes filter on `id` and `userId` together, so another user's rule looks exactly like a missing one.
// Whether the account is the user's own, in the rule's currency, and the category the user's own, of the
// rule's type, are the composite foreign keys' checks (a violation is the refusal, as in
// lib/db/transactions.ts). Whether the account is active is read back through the rule's own relation
// inside the same database transaction, which rolls back when it isn't. "Today" is passed in by the
// caller (lib/recurring/today.ts), so the rules are testable. The next date comes only from
// lib/recurring/schedule.ts. Returns plain strings, never Prisma objects. Not cached (invariant 9). See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, Modules.

export interface RuleView {
  id: string;
  type: TransactionType;
  // Unit 2.1's canonical string, with the currency's decimal places.
  amount: string;
  currency: string;
  description: string;
  category: { id: string; name: string } | null;
  account: { id: string; name: string; archived: boolean };
  unit: RecurringUnit;
  count: number;
  // Calendar dates, YYYY-MM-DD.
  startsOn: string;
  endsOn: string | null;
  occurrenceLimit: number | null;
  postedCount: number;
  lastPostedOn: string | null;
  nextDueOn: string | null;
  paused: boolean;
  status: RuleStatus;
}

// Nothing was written: the account isn't one of the user's active accounts in the rule's currency, the
// category isn't one of the user's of the rule's type, the user already has 50 rules, a changed start is
// before today, a limit is below the entries already added, or (resuming) the account is archived.
export interface RuleRefused {
  error: "account" | "category" | "limit" | "starts-on" | "occurrence-limit" | "account-archived";
}

const REFUSALS: Readonly<Record<string, RuleRefused["error"]>> = {
  recurring_rules_account_id_user_id_currency_fkey: "account",
  recurring_rules_category_id_user_id_type_fkey: "category",
};

// Interactive transactions time out after 5 seconds by default; each round trip from a laptop to the
// pooler takes about 300ms, so allow more (as lib/db/transactions.ts).
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

// Which key a Prisma error refused, or null for any other error (the `pg` adapter names the constraint in
// meta.driverAdapterError, unit 2.4 step 1).
function refusedKey(error: unknown): RuleRefused["error"] | null {
  const prismaError = error as { code?: unknown; meta?: { driverAdapterError?: unknown } } | null;
  if (prismaError?.code !== "P2003") {
    return null;
  }
  const cause = (prismaError.meta?.driverAdapterError as { cause?: { constraint?: { index?: unknown } } } | undefined)
    ?.cause;
  const name = cause?.constraint?.index;
  return typeof name === "string" && Object.hasOwn(REFUSALS, name) ? REFUSALS[name] : null;
}

// Thrown out of a database transaction to roll it back and return a refusal.
class Refusal extends Error {
  constructor(readonly refused: RuleRefused) {
    super("refused");
  }
}

async function refusingKeys<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const key = refusedKey(error);
    throw key ? new Refusal({ error: key }) : error;
  }
}

async function orRefused<T>(work: () => Promise<T>): Promise<T | RuleRefused> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Refusal) {
      return error.refused;
    }
    throw error;
  }
}

const viewFields = {
  id: true,
  type: true,
  amount: true,
  currency: true,
  description: true,
  category: { select: { id: true, name: true } },
  account: { select: { id: true, name: true, archivedAt: true } },
  intervalUnit: true,
  intervalCount: true,
  startsOn: true,
  endsOn: true,
  occurrenceLimit: true,
  postedCount: true,
  lastPostedOn: true,
  nextDueOn: true,
  pausedAt: true,
} as const satisfies Prisma.RecurringRuleSelect;

type RuleRow = Prisma.RecurringRuleGetPayload<{ select: typeof viewFields }>;

function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function fromDbDateOrNull(date: Date | null): string | null {
  return date === null ? null : fromDbDate(date);
}

// A calendar date is written as that day's UTC midnight (as lib/db/transactions.ts).
function toDbDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function toDbDateOrNull(isoDate: string | null): Date | null {
  return isoDate === null ? null : toDbDate(isoDate);
}

function toView(row: RuleRow): RuleView {
  const decimals = isSupportedCurrency(row.currency) ? currencyDecimals(row.currency) : 2;
  const nextDueOn = fromDbDateOrNull(row.nextDueOn);
  const paused = row.pausedAt !== null;
  return {
    id: row.id,
    type: row.type,
    amount: row.amount.toFixed(decimals),
    currency: row.currency,
    description: row.description,
    category: row.category ? { id: row.category.id, name: row.category.name } : null,
    account: { id: row.account.id, name: row.account.name, archived: row.account.archivedAt !== null },
    unit: row.intervalUnit,
    count: row.intervalCount,
    startsOn: fromDbDate(row.startsOn),
    endsOn: fromDbDateOrNull(row.endsOn),
    occurrenceLimit: row.occurrenceLimit,
    postedCount: row.postedCount,
    lastPostedOn: fromDbDateOrNull(row.lastPostedOn),
    nextDueOn,
    paused,
    status: ruleStatus({ paused, nextDueOn }),
  };
}

// Prisma reads each relation with its own statement, so an account deleted between them comes back null
// although the schema requires it; such a rule is being deleted, so it reads as missing (as transactions).
function toViewIfWhole(row: RuleRow): RuleView | null {
  return (row.account as RuleRow["account"] | null) === null ? null : toView(row);
}

const STATUS_ORDER: Record<RuleStatus, number> = { active: 0, paused: 1, ended: 2 };

// Active rules by next date, then paused, then ended; ties by description ignoring case.
function byListOrder(a: RuleView, b: RuleView): number {
  return (
    STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
    (a.status === "active" && a.nextDueOn !== b.nextDueOn ? ((a.nextDueOn ?? "") < (b.nextDueOn ?? "") ? -1 : 1) : 0) ||
    a.description.localeCompare(b.description, "en", { sensitivity: "base" })
  );
}

function scheduleOf(values: RuleValues): Schedule {
  return { unit: values.unit, count: values.count, startsOn: values.startsOn, endsOn: values.endsOn };
}

function toDbData(values: RuleValues) {
  return {
    type: values.type,
    amount: values.amount,
    currency: values.currency,
    accountId: values.accountId,
    categoryId: values.categoryId,
    description: values.description,
    intervalUnit: values.unit,
    intervalCount: values.count,
    startsOn: toDbDate(values.startsOn),
    endsOn: toDbDateOrNull(values.endsOn),
    occurrenceLimit: values.endsAfter,
  };
}

async function readView(tx: TxClient, userId: string, id: string): Promise<RuleView> {
  return toView(await tx.recurringRule.findFirstOrThrow({ where: { id, userId }, select: viewFields }));
}

// The user's rules in list order.
export async function listRules(userId: string): Promise<RuleView[]> {
  const rows = await db.recurringRule.findMany({ where: { userId }, select: viewFields });
  return rows
    .map(toViewIfWhole)
    .filter((view): view is RuleView => view !== null)
    .sort(byListOrder);
}

// One of the user's rules, or null when it is missing or someone else's.
export async function getRule(userId: string, id: string): Promise<RuleView | null> {
  const row = await db.recurringRule.findFirst({ where: { id, userId }, select: viewFields });
  return row ? toViewIfWhole(row) : null;
}

// Adds a rule, with its next date worked out from `today`. The limit is counted, and the account checked
// to be active, in the same database transaction as the insert. Nothing is posted.
export async function createRule(userId: string, values: RuleValues, today: string): Promise<RuleView | RuleRefused> {
  const nextDueOn = nextDueDate(
    scheduleOf(values),
    { occurrenceLimit: values.endsAfter, postedCount: 0, lastPostedOn: null },
    today,
  );
  return orRefused(() =>
    db.$transaction(async (tx) => {
      if ((await tx.recurringRule.count({ where: { userId } })) >= RULES_MAX) {
        throw new Refusal({ error: "limit" });
      }
      const row = await refusingKeys(() =>
        tx.recurringRule.create({
          data: { userId, ...toDbData(values), nextDueOn: toDbDateOrNull(nextDueOn) },
          select: viewFields,
        }),
      );
      if (row.account.archivedAt !== null) {
        throw new Refusal({ error: "account" });
      }
      return toView(row);
    }, TRANSACTION_OPTIONS),
  );
}

function sameSchedule(
  stored: { intervalUnit: RecurringUnit; intervalCount: number; startsOn: Date; endsOn: Date | null; occurrenceLimit: number | null },
  values: RuleValues,
): boolean {
  return (
    stored.intervalUnit === values.unit &&
    stored.intervalCount === values.count &&
    fromDbDate(stored.startsOn) === values.startsOn &&
    fromDbDateOrNull(stored.endsOn) === values.endsOn &&
    stored.occurrenceLimit === values.endsAfter
  );
}

// Changes one of the user's rules and returns it, or null when it is missing or someone else's. Changing
// only the amount, description, account or category keeps the next date; changing the repeat, start or
// end works it out again from `today`. A changed start can't be before today (Question E), and a limit
// can't be below the entries already added. The account must be active unless it is the rule's own
// (unit 4.1b pauses the rules of an archived account; moving one to an active account is how it resumes).
export async function updateRule(
  userId: string,
  id: string,
  values: RuleValues,
  today: string,
): Promise<RuleView | RuleRefused | null> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      const stored = await tx.recurringRule.findFirst({
        where: { id, userId },
        select: {
          accountId: true,
          intervalUnit: true,
          intervalCount: true,
          startsOn: true,
          endsOn: true,
          occurrenceLimit: true,
          postedCount: true,
          lastPostedOn: true,
        },
      });
      if (!stored) {
        return null;
      }
      if (values.startsOn !== fromDbDate(stored.startsOn) && values.startsOn < today) {
        throw new Refusal({ error: "starts-on" });
      }
      if (values.endsAfter !== null && values.endsAfter < stored.postedCount) {
        throw new Refusal({ error: "occurrence-limit" });
      }
      const data: Prisma.RecurringRuleUncheckedUpdateManyInput = toDbData(values);
      if (!sameSchedule(stored, values)) {
        const nextDueOn = nextDueDate(
          scheduleOf(values),
          {
            occurrenceLimit: values.endsAfter,
            postedCount: stored.postedCount,
            lastPostedOn: fromDbDateOrNull(stored.lastPostedOn),
          },
          today,
        );
        data.nextDueOn = toDbDateOrNull(nextDueOn);
      }
      await refusingKeys(() => tx.recurringRule.updateMany({ where: { id, userId }, data }));
      const view = await readView(tx, userId, id);
      if (view.account.archived && view.account.id !== stored.accountId) {
        throw new Refusal({ error: "account" });
      }
      return view;
    }, TRANSACTION_OPTIONS),
  );
}

// Pauses one of the user's rules (Question C). Pausing a paused rule changes nothing. False when it is
// missing or someone else's.
export async function pauseRule(userId: string, id: string): Promise<boolean> {
  const { count } = await db.recurringRule.updateMany({ where: { id, userId, pausedAt: null }, data: { pausedAt: new Date() } });
  return count > 0 || (await db.recurringRule.count({ where: { id, userId } })) > 0;
}

// Resumes one of the user's rules: its next date is worked out again from `today`, so the dates missed
// while it was paused are skipped (Question C). Refused while its account is archived. Null when it is
// missing or someone else's; a rule that isn't paused is returned unchanged.
export async function resumeRule(userId: string, id: string, today: string): Promise<RuleView | RuleRefused | null> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      const row = await tx.recurringRule.findFirst({ where: { id, userId }, select: viewFields });
      if (!row) {
        return null;
      }
      const view = toView(row);
      if (!view.paused) {
        return view;
      }
      if (view.account.archived) {
        throw new Refusal({ error: "account-archived" });
      }
      const nextDueOn = nextDueDate(
        { unit: view.unit, count: view.count, startsOn: view.startsOn, endsOn: view.endsOn },
        view,
        today,
      );
      await tx.recurringRule.updateMany({
        where: { id, userId },
        data: { pausedAt: null, nextDueOn: toDbDateOrNull(nextDueOn) },
      });
      return readView(tx, userId, id);
    }, TRANSACTION_OPTIONS),
  );
}

// Deletes one of the user's rules. The entries it added stay as plain transactions: their link is cleared
// first, in the same database transaction. False when it is missing or someone else's.
export async function deleteRule(userId: string, id: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await unlinkRuleEntries(tx, userId, [id]);
    const { count } = await tx.recurringRule.deleteMany({ where: { id, userId } });
    return count > 0;
  }, TRANSACTION_OPTIONS);
}

// Unit 4.1b, Repeat in Add transaction (Question G): the rule and its first entry, in one database
// transaction, so either both are saved or neither. The entry's Date is the rule's start; the rule starts
// with that entry counted (`posted_count` 1, `last_posted_on` the Date) and its next date after it. The
// 50-rule limit and the active-account check are 4.1a's. A refused account or category comes from the
// rule's own keys, which are the same as the entry's.
export interface RuleWithFirstEntry {
  transaction: TransactionView;
  rule: RuleView;
}

export async function createRuleWithFirstEntry(
  userId: string,
  values: NewTransactionValues & { repeat: RepeatValues },
  today: string,
): Promise<RuleWithFirstEntry | RuleRefused> {
  const { repeat } = values;
  const schedule: Schedule = { unit: repeat.unit, count: repeat.count, startsOn: values.occurredOn, endsOn: repeat.endsOn };
  const nextDueOn = nextDueDate(
    schedule,
    { occurrenceLimit: repeat.endsAfter, postedCount: 1, lastPostedOn: values.occurredOn },
    today,
  );
  return orRefused(() =>
    db.$transaction(async (tx) => {
      if ((await tx.recurringRule.count({ where: { userId } })) >= RULES_MAX) {
        throw new Refusal({ error: "limit" });
      }
      const row = await refusingKeys(() =>
        tx.recurringRule.create({
          data: {
            userId,
            type: values.type,
            amount: values.amount,
            currency: values.currency,
            accountId: values.accountId,
            categoryId: values.categoryId,
            description: values.description,
            intervalUnit: repeat.unit,
            intervalCount: repeat.count,
            startsOn: toDbDate(values.occurredOn),
            endsOn: toDbDateOrNull(repeat.endsOn),
            occurrenceLimit: repeat.endsAfter,
            postedCount: 1,
            lastPostedOn: toDbDate(values.occurredOn),
            nextDueOn: toDbDateOrNull(nextDueOn),
          },
          select: { id: true, account: { select: { archivedAt: true } } },
        }),
      );
      if (row.account.archivedAt !== null) {
        throw new Refusal({ error: "account" });
      }
      const transaction = await createRuleEntry(tx, userId, values, row.id);
      return { transaction, rule: await readView(tx, userId, row.id) };
    }, TRANSACTION_OPTIONS),
  );
}

// How many rules use one of the user's accounts: all of them (paused and ended included) and the active
// ones (running, with a next date). Unit 4.1b: the account's page and its archive and delete dialogs.
export interface AccountRuleCounts {
  total: number;
  active: number;
}

const ACTIVE = { pausedAt: null, nextDueOn: { not: null } } as const;

export async function countAccountRules(userId: string, accountId: string): Promise<AccountRuleCounts> {
  const [total, active] = await Promise.all([
    db.recurringRule.count({ where: { userId, accountId } }),
    db.recurringRule.count({ where: { userId, accountId, ...ACTIVE } }),
  ]);
  return { total, active };
}

// Unit 4.1b (Question H): archiving an account pauses its active rules, inside the caller's database
// transaction (lib/db/accounts.ts's archiveAccount), counted there, so a rule added in another tab is
// paused too. Returns how many were paused.
export async function pauseAccountRules(tx: TxClient, userId: string, accountId: string): Promise<number> {
  const { count } = await tx.recurringRule.updateMany({
    where: { userId, accountId, ...ACTIVE },
    data: { pausedAt: new Date() },
  });
  return count;
}

// Unit 4.1b (Question H): deleting an account deletes its rules, inside the caller's database transaction
// (lib/db/accounts.ts's deleteAccount). Their entries lose their link first, then follow the delete's
// choice like any other entry. Returns how many were deleted.
export async function deleteAccountRules(tx: TxClient, userId: string, accountId: string): Promise<number> {
  const rules = await tx.recurringRule.findMany({ where: { userId, accountId }, select: { id: true } });
  if (rules.length === 0) {
    return 0;
  }
  await unlinkRuleEntries(
    tx,
    userId,
    rules.map((rule) => rule.id),
  );
  const { count } = await tx.recurringRule.deleteMany({ where: { userId, accountId } });
  return count;
}

// --- Unit 4.2: the daily posting job ---

// Due rules across **every** user, for the daily job only (lib/recurring/posting.ts): running (not
// paused), not ended, next date on or before `today`; oldest first, then by ID, a page at a time from
// `recurring_rules_due_idx`. This is the one read in the data layer that isn't for one signed-in user, so
// it returns only each rule's ID, its owner and its date, never an amount or a description; every write
// that follows filters on that rule's own `id` and `userId` (architecture.md, invariant 3's exception).
export async function listDueRules(today: string, after: DueCursor | null, limit: number): Promise<DueRule[]> {
  const where: Prisma.RecurringRuleWhereInput = {
    pausedAt: null,
    nextDueOn: { not: null, lte: toDbDate(today) },
  };
  if (after !== null) {
    const afterDate = toDbDate(after.nextDueOn);
    where.OR = [{ nextDueOn: { gt: afterDate } }, { nextDueOn: afterDate, id: { gt: after.id } }];
  }
  const rows = await db.recurringRule.findMany({
    where,
    orderBy: [{ nextDueOn: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, userId: true, nextDueOn: true },
  });
  return rows.flatMap((row) => (row.nextDueOn === null ? [] : [{ id: row.id, userId: row.userId, nextDueOn: fromDbDate(row.nextDueOn) }]));
}

// Adds one due date of one of the user's rules, in one database transaction (unit 4.2): the daily job,
// and the Recurring page's add, edit and resume when the rule is due today (Question C).
//  1. The rule's row is locked, so two runs at once take turns; the second then sees the moved date.
//  2. Paused, ended, due after `today`, missing or someone else's: nothing happens ("not-due").
//  3. An archived or deleted account: the rule is paused instead ("paused"). Archiving already pauses an
//     account's rules (unit 4.1b), so this is only a safety net.
//  4. The entry for the rule's next date, dated that date (lib/db/transactions.ts's createScheduledEntry).
//     If the unique key already holds that date, nothing is added ("already-added") and `posted_count`
//     doesn't grow, but the rule still moves on, so it never sticks.
//  5. `posted_count`, `last_posted_on` and `next_due_on` (the following date, never today's jump: missed
//     dates are caught up, Question A; null once ended).
export async function postRuleEntry(userId: string, ruleId: string, today: string): Promise<PostOutcome> {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM recurring_rules WHERE id = ${ruleId}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
    if (locked.length === 0) {
      return { result: "not-due" };
    }
    const rule = await tx.recurringRule.findFirstOrThrow({
      where: { id: ruleId, userId },
      select: {
        type: true,
        amount: true,
        currency: true,
        accountId: true,
        categoryId: true,
        description: true,
        intervalUnit: true,
        intervalCount: true,
        startsOn: true,
        endsOn: true,
        occurrenceLimit: true,
        postedCount: true,
        nextDueOn: true,
        pausedAt: true,
        account: { select: { archivedAt: true, deletedAt: true } },
      },
    });
    if (rule.pausedAt !== null || rule.nextDueOn === null || fromDbDate(rule.nextDueOn) > today) {
      return { result: "not-due" };
    }
    if (rule.account.archivedAt !== null || rule.account.deletedAt !== null) {
      await tx.recurringRule.updateMany({ where: { id: ruleId, userId }, data: { pausedAt: new Date() } });
      return { result: "paused" };
    }

    const date = fromDbDate(rule.nextDueOn);
    const entryId = await createScheduledEntry(
      tx,
      userId,
      {
        ruleId,
        type: rule.type,
        amount: rule.amount,
        currency: rule.currency,
        accountId: rule.accountId,
        categoryId: rule.categoryId,
        description: rule.description,
      },
      date,
    );
    const postedCount = rule.postedCount + (entryId === null ? 0 : 1);
    const nextDueOn = followingDueDate(
      {
        unit: rule.intervalUnit,
        count: rule.intervalCount,
        startsOn: fromDbDate(rule.startsOn),
        endsOn: fromDbDateOrNull(rule.endsOn),
      },
      { occurrenceLimit: rule.occurrenceLimit, postedCount, lastPostedOn: date },
    );
    await tx.recurringRule.updateMany({
      where: { id: ruleId, userId },
      data: { postedCount, lastPostedOn: toDbDate(date), nextDueOn: toDbDateOrNull(nextDueOn) },
    });
    if (entryId === null) {
      return { result: "already-added", nextDueOn };
    }
    // Unit 6.3: the entry, for its alerts.
    const { type, currency, description, categoryId } = rule;
    const amount = rule.amount.toFixed(isSupportedCurrency(currency) ? currencyDecimals(currency) : 2);
    return {
      result: "added",
      nextDueOn,
      entry: { id: entryId, type, amount, currency, occurredOn: date, description, categoryId },
    };
  }, TRANSACTION_OPTIONS);
}
