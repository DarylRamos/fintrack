import "server-only";

import { currencyDecimals, isSupportedCurrency } from "@/lib/money/currencies";
import type { TransactionType, TransactionValues } from "@/lib/validation/transaction";

import { checkedAttachmentCount, detachAccountTransactionAttachments, detachTransactionAttachments } from "./attachments";
import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";
import { deleteUnusedTags, resolveTags } from "./tags";

// The only code that touches the `transactions` table (unit 2.2) and, since unit 2.3, its tag links in
// `transaction_tags`, which only change as part of a transaction's save. Every query filters on
// `userId`, which always comes from the verified session, never from input (invariant 3); single-row
// reads and writes filter on `id` and `userId` together, so another user's row looks exactly like a
// missing one. A save with tags (the row, its tags and links) is one database transaction. Whether the
// category is the user's own, of the transaction's type, and whether the account is the user's own, in
// the transaction's currency (unit 2.4), are the composite foreign keys' checks: a violation is the
// refusal, so no read is needed. The `pg` adapter names the violated constraint, which tells the two
// apart (checked on 2026-11-29, unit 2.4 step 1).
// Each round trip counts (about 300ms from a laptop to the pooler), so the work is kept to a few.
// Returns plain strings, never Prisma objects. Not cached (invariant 9). See
// context/feature-specs/phase-2/2.2-transaction-create-edit-delete.md, 2.3-categories-and-tags.md and
// 2.4-accounts.md.

export interface TransactionView {
  id: string;
  type: TransactionType;
  // Unit 2.1's canonical string, with the currency's decimal places ("1234.50", "1500").
  amount: string;
  currency: string;
  // The calendar date, YYYY-MM-DD.
  occurredOn: string;
  description: string;
  // Unit 2.3: optional (Question C).
  category: { id: string; name: string } | null;
  // Unit 2.3: the tag names, sorted ignoring case.
  tags: string[];
  // Unit 2.4: required. An archived account stays on its transactions; so does a deleted one (unit 2.5,
  // owner's answer F1), shown as "<name> (deleted)".
  account: { id: string; name: string; archived: boolean; deleted: boolean };
  // Unit 2.5: set only on a transfer's fee, which is changed only through its transfer (C2).
  transferId: string | null;
  // Unit 2.7: its finished receipts (always 0 on a fee), for the history's paperclip.
  attachmentCount: number;
  // When the row was entered (ISO), never shown: orders entries within a day (lib/db/history.ts).
  createdAt: string;
}

// A link was refused, and nothing was written: the category isn't one of the user's of the
// transaction's type (missing, another user's, or the other type), or the account isn't one of the
// user's in the transaction's currency (missing, another user's, or another currency).
export interface Refused {
  error: "category" | "account";
}

// The two composite foreign keys on `transactions` (prisma/migrations).
const REFUSALS: Readonly<Record<string, Refused["error"]>> = {
  transactions_category_id_user_id_type_fkey: "category",
  transactions_account_id_user_id_currency_fkey: "account",
};

// Which link a Prisma error refused, or null for any other error. A P2003 carries the constraint's name
// from the `pg` adapter (meta.driverAdapterError.cause.constraint.index). One that names neither key
// isn't a refusal this code knows, so it stays an error (SAVE_FAILED).
function refusedLink(error: unknown): Refused["error"] | null {
  const prismaError = error as { code?: unknown; meta?: { driverAdapterError?: unknown } } | null;
  if (prismaError?.code !== "P2003") {
    return null;
  }
  const cause = (prismaError.meta?.driverAdapterError as { cause?: { constraint?: { index?: unknown } } } | undefined)
    ?.cause;
  const name = cause?.constraint?.index;
  return typeof name === "string" && Object.hasOwn(REFUSALS, name) ? REFUSALS[name] : null;
}

// Thrown out of a database transaction when a link is refused, so the transaction rolls back and the
// caller returns the refusal.
class RefusedSignal extends Error {
  constructor(readonly refused: Refused) {
    super("refused");
  }
}

async function refusingLinks<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const link = refusedLink(error);
    throw link ? new RefusedSignal({ error: link }) : error;
  }
}

async function orRefused<T>(work: () => Promise<T>): Promise<T | Refused> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof RefusedSignal) {
      return error.refused;
    }
    throw error;
  }
}

// Interactive transactions time out after 5 seconds by default; a save from a laptop takes a few round
// trips of about 300ms each, so allow more. On Vercel, next to the database, it takes milliseconds.
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

const viewFields = {
  id: true,
  type: true,
  amount: true,
  currency: true,
  occurredOn: true,
  description: true,
  category: { select: { id: true, name: true } },
  tags: { select: { tag: { select: { name: true } } } },
  account: { select: { id: true, name: true, archivedAt: true, deletedAt: true } },
  transferId: true,
  createdAt: true,
  _count: checkedAttachmentCount,
} as const satisfies Prisma.TransactionSelect;

type TransactionRow = Prisma.TransactionGetPayload<{ select: typeof viewFields }>;

function toView(row: TransactionRow): TransactionView {
  // A code no longer in the list (only if the list shrinks) keeps 2 decimal places; editing the
  // transaction then asks for a supported currency.
  const decimals = isSupportedCurrency(row.currency) ? currencyDecimals(row.currency) : 2;
  return {
    id: row.id,
    type: row.type,
    amount: row.amount.toFixed(decimals),
    currency: row.currency,
    occurredOn: row.occurredOn.toISOString().slice(0, 10),
    description: row.description,
    category: row.category ? { id: row.category.id, name: row.category.name } : null,
    // A tag deleted between Prisma's statements (another save leaving it unused) comes back null; skip it.
    tags: row.tags
      .flatMap((link) => ((link.tag as typeof link.tag | null) === null ? [] : [link.tag.name]))
      .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })),
    account: {
      id: row.account.id,
      name: row.account.name,
      archived: row.account.archivedAt !== null,
      deleted: row.account.deletedAt !== null,
    },
    transferId: row.transferId,
    attachmentCount: row._count.attachments,
    createdAt: row.createdAt.toISOString(),
  };
}

// Prisma reads each relation with its own statement (no relation joins), so an account deleted between
// them (another request deleting the account with its history) comes back null although the schema
// requires it (a tag too: see toView). Such a transaction is being deleted, so it reads as missing. Found in unit 2.6, when a
// parallel Playwright run's clean-up raced the history and threw "Cannot read properties of null".
function toViewIfWhole(row: TransactionRow): TransactionView | null {
  return (row.account as TransactionRow["account"] | null) === null ? null : toView(row);
}

// A calendar date is written as that day's UTC midnight and read back as the UTC date, so no time zone
// ever shifts it by a day.
function toDbDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function toDbData(input: TransactionValues) {
  return {
    type: input.type,
    amount: input.amount,
    currency: input.currency,
    occurredOn: toDbDate(input.occurredOn),
    description: input.description,
    categoryId: input.categoryId,
    accountId: input.accountId,
  };
}

// Links the transaction to these names' tags, creating new tags.
async function linkTags(tx: TxClient, userId: string, transactionId: string, names: readonly string[]) {
  const tagIds = await resolveTags(tx, userId, names);
  if (tagIds.length > 0) {
    await tx.transactionTag.createMany({ data: tagIds.map((tagId) => ({ transactionId, tagId, userId })) });
  }
}

async function readView(tx: TxClient, userId: string, id: string): Promise<TransactionView> {
  return toView(await tx.transaction.findFirstOrThrow({ where: { id, userId }, select: viewFields }));
}

// The user's transactions with these IDs, in no particular order (unit 2.6: lib/db/history.ts picks
// and orders the IDs, then puts these back in its order). Another user's ID matches nothing.
export async function getTransactionViews(userId: string, ids: readonly string[]): Promise<TransactionView[]> {
  if (ids.length === 0) {
    return [];
  }
  const rows = await db.transaction.findMany({ where: { userId, id: { in: [...ids] } }, select: viewFields });
  return rows.map(toViewIfWhole).filter((view): view is TransactionView => view !== null);
}

// One of the user's transactions, or null when it is missing or belongs to someone else.
export async function getTransaction(userId: string, id: string): Promise<TransactionView | null> {
  const row = await db.transaction.findFirst({ where: { id, userId }, select: viewFields });
  return row ? toViewIfWhole(row) : null;
}

// A new transaction can't leave a tag unused, so there's no clean-up. With no tags it is one query.
export async function createTransaction(
  userId: string,
  input: TransactionValues,
): Promise<TransactionView | Refused> {
  const data = { userId, ...toDbData(input) };
  if (input.tags.length === 0) {
    return orRefused(async () => toView(await refusingLinks(() => db.transaction.create({ data, select: viewFields }))));
  }
  return orRefused(() =>
    db.$transaction(async (tx) => {
      const { id } = await refusingLinks(() => tx.transaction.create({ data, select: { id: true } }));
      await linkTags(tx, userId, id, input.tags);
      return readView(tx, userId, id);
    }, TRANSACTION_OPTIONS),
  );
}

// Updates one of the user's transactions and returns it, or null when it is missing or someone else's.
// The row is written before any tag work, so a missing row creates no tags. A transfer's fee looks
// missing: it changes only through its transfer (unit 2.5, C2).
export async function updateTransaction(
  userId: string,
  id: string,
  input: TransactionValues,
): Promise<TransactionView | Refused | null> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      const { count } = await refusingLinks(() =>
        tx.transaction.updateMany({ where: { id, userId, transferId: null }, data: toDbData(input) }),
      );
      if (count === 0) {
        return null;
      }
      await tx.transactionTag.deleteMany({ where: { transactionId: id, userId } });
      await linkTags(tx, userId, id, input.tags);
      await deleteUnusedTags(tx, userId);
      return readView(tx, userId, id);
    }, TRANSACTION_OPTIONS),
  );
}

// Deletes one of the user's transactions (its tag links go with it, by cascade) and any tags it leaves
// unused. Its receipts are detached first (unit 2.7), so their files are removed next. False when it is
// missing or someone else's, or a transfer's fee (deleted only with its transfer, unit 2.5).
export async function deleteTransaction(userId: string, id: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await detachTransactionAttachments(tx, userId, [id]);
    const { count } = await tx.transaction.deleteMany({ where: { id, userId, transferId: null } });
    if (count === 0) {
      return false;
    }
    await deleteUnusedTags(tx, userId);
    return true;
  }, TRANSACTION_OPTIONS);
}

// Deletes every transaction on one of the user's accounts, transfer fees included (their tag links go
// with them, by cascade), inside the caller's database transaction. Only lib/db/accounts.ts's
// deleteAccount uses it, for an archived account deleted with its history (unit 2.4, Question E2; unit
// 2.5, F2); the caller then removes unused tags. Their receipts are detached first (unit 2.7).
export async function deleteAccountTransactions(tx: TxClient, userId: string, accountId: string): Promise<number> {
  await detachAccountTransactionAttachments(tx, userId, accountId);
  const { count } = await tx.transaction.deleteMany({ where: { userId, accountId } });
  return count;
}

// A transfer's fee (unit 2.5, Question C): an expense on the transfer's From account, in its currency,
// with no category or tags (C2). Only lib/db/transfers.ts uses these, inside its own database
// transaction, so the fee is always written with its transfer.
export interface TransferFee {
  amount: string;
  currency: string;
  occurredOn: string;
  accountId: string;
}

export const TRANSFER_FEE_DESCRIPTION = "Transfer fee";

function feeData(fee: TransferFee) {
  return {
    type: "expense" as const,
    amount: fee.amount,
    currency: fee.currency,
    occurredOn: toDbDate(fee.occurredOn),
    description: TRANSFER_FEE_DESCRIPTION,
    accountId: fee.accountId,
    categoryId: null,
  };
}

export async function createTransferFee(tx: TxClient, userId: string, transferId: string, fee: TransferFee): Promise<void> {
  await tx.transaction.create({ data: { userId, transferId, ...feeData(fee) }, select: { id: true } });
}

// Changes the transfer's fee, creating it when there was none. Its tags (none) are untouched.
export async function updateTransferFee(tx: TxClient, userId: string, transferId: string, fee: TransferFee): Promise<void> {
  const { count } = await tx.transaction.updateMany({ where: { userId, transferId }, data: feeData(fee) });
  if (count === 0) {
    await createTransferFee(tx, userId, transferId, fee);
  }
}

export async function deleteTransferFee(tx: TxClient, userId: string, transferId: string): Promise<void> {
  await tx.transaction.deleteMany({ where: { userId, transferId } });
}

// Deletes the fees of these transfers (before the transfers themselves, which the fee key requires).
export async function deleteTransferFees(tx: TxClient, userId: string, transferIds: readonly string[]): Promise<void> {
  if (transferIds.length > 0) {
    await tx.transaction.deleteMany({ where: { userId, transferId: { in: [...transferIds] } } });
  }
}

// Deletes the fees on one account (the From account of their transfers), for an account deleted with its
// history (unit 2.5, F2).
export async function deleteAccountFees(tx: TxClient, userId: string, accountId: string): Promise<void> {
  await tx.transaction.deleteMany({ where: { userId, accountId, transferId: { not: null } } });
}

// Clears the link from some of the user's recurring rules to the entries they added, inside the caller's
// database transaction, so deleting the rules keeps them as plain transactions (unit 4.1a; unit 4.1b: an
// account's rules). Only lib/db/recurring-rules.ts uses it. `recurring_on` stays, as a record of the date
// each was added for.
export async function unlinkRuleEntries(tx: TxClient, userId: string, ruleIds: readonly string[]): Promise<void> {
  if (ruleIds.length > 0) {
    await tx.transaction.updateMany({
      where: { userId, recurringRuleId: { in: [...ruleIds] } },
      data: { recurringRuleId: null },
    });
  }
}

// Unit 4.1b: a rule's first entry, added with the rule by Repeat in Add transaction, inside the caller's
// database transaction (lib/db/recurring-rules.ts's createRuleWithFirstEntry). Linked to the rule for its
// own date, so unit 4.2's job never adds that date again. With its tags.
export async function createRuleEntry(
  tx: TxClient,
  userId: string,
  input: TransactionValues,
  ruleId: string,
): Promise<TransactionView> {
  const { id } = await tx.transaction.create({
    data: { userId, ...toDbData(input), recurringRuleId: ruleId, recurringOn: toDbDate(input.occurredOn) },
    select: { id: true },
  });
  await linkTags(tx, userId, id, input.tags);
  return readView(tx, userId, id);
}

// Unit 4.2: an entry a rule adds on its date (the daily job, or saving a rule due today), inside the
// caller's database transaction (lib/db/recurring-rules.ts's postRuleEntry). The rule's fields, dated the
// schedule date even when added late, linked for that date; no tags or receipts (4.1a Question F).
// `ON CONFLICT DO NOTHING` (`skipDuplicates`): when the unique (`recurring_rule_id`, `recurring_on`)
// already holds this date, nothing is added and it returns null (invariant 8); else the new entry's ID.
export interface ScheduledEntry {
  ruleId: string;
  type: TransactionType;
  // The rule's stored amount, passed through as Prisma's Decimal (never a float).
  amount: Prisma.Decimal;
  currency: string;
  accountId: string;
  categoryId: string | null;
  description: string;
}

export async function createScheduledEntry(
  tx: TxClient,
  userId: string,
  entry: ScheduledEntry,
  date: string,
): Promise<string | null> {
  const [created] = await tx.transaction.createManyAndReturn({
    data: [
      {
        userId,
        type: entry.type,
        amount: entry.amount,
        currency: entry.currency,
        occurredOn: toDbDate(date),
        description: entry.description,
        categoryId: entry.categoryId,
        accountId: entry.accountId,
        recurringRuleId: entry.ruleId,
        recurringOn: toDbDate(date),
      },
    ],
    skipDuplicates: true,
    select: { id: true },
  });
  return created?.id ?? null;
}

// Unit 4.1b: the rule that added one of the user's transactions, for the entry's page, or null when none
// did (or its rule was deleted). Read on its own, so the history's rows don't pay for it.
export interface RuleLink {
  ruleId: string;
  unit: "day" | "week" | "month" | "year";
  count: number;
  startsOn: string;
}

export async function getRuleLink(userId: string, id: string): Promise<RuleLink | null> {
  const row = await db.transaction.findFirst({
    where: { id, userId },
    select: { recurringRule: { select: { id: true, intervalUnit: true, intervalCount: true, startsOn: true } } },
  });
  const rule = row?.recurringRule ?? null;
  return rule === null
    ? null
    : { ruleId: rule.id, unit: rule.intervalUnit, count: rule.intervalCount, startsOn: rule.startsOn.toISOString().slice(0, 10) };
}
