import "server-only";

import { z } from "zod";

import { ACCOUNT_KINDS, type AccountKind } from "@/lib/accounts/kinds";
import { currencyDecimals, isSupportedCurrency } from "@/lib/money/currencies";
import { ACCOUNTS_MAX, type AccountValues, nameMatches } from "@/lib/validation/account";

import { db, type TxClient } from "./client";
import { Prisma } from "./generated/prisma/client";
import { deleteAccountRules, pauseAccountRules } from "./recurring-rules";
import { deleteUnusedTags } from "./tags";
import { deleteAccountTransactions } from "./transactions";
import { removeAccountSides } from "./transfers";

// The only code that touches the `accounts` table (unit 2.4). Every query filters on `userId`, which
// always comes from the verified session, never from input (invariant 3); single-row ones filter on `id`
// and `userId` together, so another user's account looks exactly like a missing one. Balances are
// computed in Postgres, never stored: the opening balance plus the account's income minus its expenses,
// minus what it sent and plus what it received by transfer (unit 2.5), whatever their dates. The
// transactions' and transfers' composite foreign keys (account, user, currency) keep a used account's
// currency fixed and refuse deleting a used account (Restrict). An archived account with history is
// deleted either without its history (hidden with `deleted_at`, owner's answer F1) or with it (its own
// entries removed explicitly first, F2); neither changes another account's balance. A deleted account is
// left out of every read and write here; only the entries that use it still show it. Returns plain
// strings, never Prisma objects. Not cached (invariant 9). See context/feature-specs/phase-2/2.4-accounts.md and
// 2.5-transfers.md, Data Layer.

export interface AccountView {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  // Signed canonical strings with the currency's decimal places ("-1200.00", "0", "1500" in JPY).
  openingBalance: string;
  // Opening balance + income − expenses − sent + received.
  balance: string;
  archived: boolean;
  // Transactions on the account, transfer fees included.
  transactionCount: number;
  // Transfer sides on the account, sent plus received (unit 2.5). Used by the delete rules and dialog
  // only; Accounts never shows it (Question E).
  transferCount: number;
}

// Nothing was written: the name is taken (ignoring case, among live accounts, archived ones included),
// the user already has 30 live accounts, or a used account's currency would change.
export interface AccountRefused {
  error: "duplicate" | "limit" | "currency-in-use";
}

export type DeleteAccountResult = "deleted" | "in-use" | "confirm" | "missing";

const UNIQUE_NAME_INDEX = "accounts_user_id_name_key";
// The keys that refuse changing a used account's currency or deleting a used account (Restrict).
const ACCOUNT_KEYS: ReadonlySet<string> = new Set([
  "transactions_account_id_user_id_currency_fkey",
  "transfers_from_account_id_user_id_from_currency_fkey",
  "transfers_to_account_id_user_id_to_currency_fkey",
]);
// A recurring rule's key onto its account (unit 4.1a): it keeps a used account's currency fixed too. Since
// unit 4.1b deleting an account deletes its rules first, so it refuses a delete only when a racing request
// adds a rule meanwhile.
const RULE_ACCOUNT_KEY = "recurring_rules_account_id_user_id_currency_fkey";

// Interactive transactions time out after 5 seconds by default; each round trip from a laptop to the
// pooler takes about 300ms, so allow more (as lib/db/transactions.ts).
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

// The constraint a Prisma error names (the `pg` adapter puts it in meta.driverAdapterError, unit 2.4
// step 1), with its code.
function violated(error: unknown, code: "P2002" | "P2003"): string | null {
  const prismaError = error as { code?: unknown; meta?: { driverAdapterError?: unknown } } | null;
  if (prismaError?.code !== code) {
    return null;
  }
  const cause = (prismaError.meta?.driverAdapterError as { cause?: { constraint?: { index?: unknown } } } | undefined)
    ?.cause;
  const name = cause?.constraint?.index;
  return typeof name === "string" ? name : null;
}

function isDuplicateName(error: unknown): boolean {
  return violated(error, "P2002") === UNIQUE_NAME_INDEX;
}

function isUsedByEntries(error: unknown): boolean {
  const name = violated(error, "P2003");
  return name !== null && ACCOUNT_KEYS.has(name);
}

function isUsedByRules(error: unknown): boolean {
  return violated(error, "P2003") === RULE_ACCOUNT_KEY;
}

// The balance query's rows, checked with Zod (code-standards.md: `$queryRaw` results are external
// input). Numerics come back as text, so nothing passes through a float.
const DECIMAL_TEXT = /^-?\d+(?:\.\d+)?$/;

const accountRowSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  kind: z.enum(ACCOUNT_KINDS),
  currency: z.string(),
  opening_balance: z.string().regex(DECIMAL_TEXT),
  balance: z.string().regex(DECIMAL_TEXT),
  archived: z.boolean(),
  transaction_count: z.number().int().nonnegative(),
  transfer_count: z.number().int().nonnegative(),
});

type AccountRow = z.infer<typeof accountRowSchema>;

// A code no longer in the list (only if the list shrinks) keeps 2 decimal places, as transactions do.
function decimalsFor(currency: string): number {
  return isSupportedCurrency(currency) ? currencyDecimals(currency) : 2;
}

// Postgres's numeric text ("-1200.0000") in the currency's canonical form ("-1200.00"); never "-0.00".
function canonical(text: string, currency: string): string {
  const fixed = new Prisma.Decimal(text).toFixed(decimalsFor(currency));
  return /^-0(?:\.0+)?$/.test(fixed) ? fixed.slice(1) : fixed;
}

function toView(row: AccountRow): AccountView {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    currency: row.currency,
    openingBalance: canonical(row.opening_balance, row.currency),
    balance: canonical(row.balance, row.currency),
    archived: row.archived,
    transactionCount: row.transaction_count,
    transferCount: row.transfer_count,
  };
}

function byName(a: AccountView, b: AccountView): number {
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

// The user's live accounts with their balances and counts in one query, or one account's when `id` is
// given. Three pre-aggregated subqueries (transactions by account, transfers by From, transfers by To),
// each filtered on user_id, so nothing is counted twice. A side whose account was deleted with its
// history (null) counts nowhere.
async function readAccounts(client: TxClient | typeof db, userId: string, id?: string): Promise<AccountView[]> {
  const rows: unknown = await client.$queryRaw`
    SELECT
      a.id::text AS id,
      a.name,
      a.kind::text AS kind,
      a.currency,
      a.opening_balance::text AS opening_balance,
      (a.opening_balance + COALESCE(t.net, 0) - COALESCE(s.total, 0) + COALESCE(r.total, 0))::text AS balance,
      (a.archived_at IS NOT NULL) AS archived,
      COALESCE(t.n, 0)::int AS transaction_count,
      (COALESCE(s.n, 0) + COALESCE(r.n, 0))::int AS transfer_count
    FROM accounts a
    LEFT JOIN (
      SELECT account_id, SUM(CASE type WHEN 'income' THEN amount ELSE -amount END) AS net, COUNT(*) AS n
      FROM transactions WHERE user_id = ${userId}::uuid GROUP BY account_id
    ) t ON t.account_id = a.id
    LEFT JOIN (
      SELECT from_account_id AS account_id, SUM(from_amount) AS total, COUNT(*) AS n
      FROM transfers WHERE user_id = ${userId}::uuid AND from_account_id IS NOT NULL GROUP BY from_account_id
    ) s ON s.account_id = a.id
    LEFT JOIN (
      SELECT to_account_id AS account_id, SUM(to_amount) AS total, COUNT(*) AS n
      FROM transfers WHERE user_id = ${userId}::uuid AND to_account_id IS NOT NULL GROUP BY to_account_id
    ) r ON r.account_id = a.id
    WHERE a.user_id = ${userId}::uuid AND a.deleted_at IS NULL
      ${id === undefined ? Prisma.empty : Prisma.sql`AND a.id = ${id}::uuid`}`;
  return z.array(accountRowSchema).parse(rows).map(toView);
}

// The user's accounts: active ones first, then archived ones, each alphabetical ignoring case.
export async function listAccounts(userId: string): Promise<AccountView[]> {
  const accounts = await readAccounts(db, userId);
  return [...accounts.filter((a) => !a.archived).sort(byName), ...accounts.filter((a) => a.archived).sort(byName)];
}

// An account as the history's Account filter offers it (unit 2.6).
export interface FilterAccount {
  id: string;
  name: string;
  currency: string;
  archived: boolean;
  deleted: boolean;
}

// Every account of the user's for the history's Account filter, deleted ones included (only accounts
// deleted without their history, F1, remain deleted, and each still has entries): the one read here that
// includes them, as the 2.6 spec allows. No balances, so it is one cheap query. Alphabetical ignoring case;
// the filter groups them.
export async function listFilterAccounts(userId: string): Promise<FilterAccount[]> {
  const rows = await db.account.findMany({
    where: { userId },
    select: { id: true, name: true, currency: true, archivedAt: true, deletedAt: true },
  });
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      currency: row.currency,
      archived: row.archivedAt !== null,
      deleted: row.deletedAt !== null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

// One of the user's accounts with its balance and count, or null when it is missing or someone else's
// (the account page, owner's UI change of 2026-11-29).
export async function getAccount(userId: string, id: string): Promise<AccountView | null> {
  const [account] = await readAccounts(db, userId, id);
  return account ?? null;
}

function toDbData(input: AccountValues) {
  return { name: input.name, kind: input.kind, currency: input.currency, openingBalance: input.openingBalance };
}

// Thrown out of a database transaction to roll it back and return a refusal.
class Refusal extends Error {
  constructor(readonly refused: AccountRefused) {
    super("refused");
  }
}

// Adds an account. The limit is counted in the same database transaction as the insert. A new account
// has no transactions, so its balance is its opening balance.
export async function createAccount(userId: string, input: AccountValues): Promise<AccountView | AccountRefused> {
  try {
    return await db.$transaction(async (tx) => {
      if ((await tx.account.count({ where: { userId, deletedAt: null } })) >= ACCOUNTS_MAX) {
        throw new Refusal({ error: "limit" });
      }
      let created: { id: string };
      try {
        created = await tx.account.create({ data: { userId, ...toDbData(input) }, select: { id: true } });
      } catch (error) {
        throw isDuplicateName(error) ? new Refusal({ error: "duplicate" }) : error;
      }
      const opening = canonical(input.openingBalance, input.currency);
      return {
        id: created.id,
        name: input.name,
        kind: input.kind,
        currency: input.currency,
        openingBalance: opening,
        balance: opening,
        archived: false,
        transactionCount: 0,
        transferCount: 0,
      };
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof Refusal) {
      return error.refused;
    }
    throw error;
  }
}

// Changes one of the user's accounts and returns it with its balance, or null when it is missing or
// someone else's. Changing a used account's currency is refused by the foreign key (Restrict).
export async function updateAccount(
  userId: string,
  id: string,
  input: AccountValues,
): Promise<AccountView | AccountRefused | null> {
  let count: number;
  try {
    ({ count } = await db.account.updateMany({ where: { id, userId, deletedAt: null }, data: toDbData(input) }));
  } catch (error) {
    if (isDuplicateName(error)) {
      return { error: "duplicate" };
    }
    if (isUsedByEntries(error) || isUsedByRules(error)) {
      return { error: "currency-in-use" };
    }
    throw error;
  }
  if (count === 0) {
    return null;
  }
  const [account] = await readAccounts(db, userId, id);
  return account ?? null;
}

// Archives (hides from new transactions) or restores one of the user's accounts. False when it is
// missing or someone else's. Archiving keeps the first archive time.
export async function setAccountArchived(userId: string, id: string, archived: boolean): Promise<boolean> {
  if (archived) {
    return (await archiveAccount(userId, id)) !== null;
  }
  const { count } = await db.account.updateMany({ where: { id, userId, deletedAt: null }, data: { archivedAt: null } });
  // Restoring resumes no rule (unit 4.1b): each is resumed on its own page.
  return count > 0;
}

// Archives one of the user's live accounts and pauses its active recurring rules, in one database
// transaction (unit 4.1b, Question H), and says how many rules it paused. Archiving an account that is
// already archived is a success that pauses nothing. Null when it is missing, deleted or someone else's.
export async function archiveAccount(userId: string, id: string): Promise<{ pausedRules: number } | null> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.account.updateMany({
      where: { id, userId, archivedAt: null, deletedAt: null },
      data: { archivedAt: new Date() },
    });
    if (count === 0) {
      return (await tx.account.count({ where: { id, userId, deletedAt: null } })) > 0 ? { pausedRules: 0 } : null;
    }
    return { pausedRules: await pauseAccountRules(tx, userId, id) };
  }, TRANSACTION_OPTIONS);
}

export interface DeleteAccountOptions {
  // The dialog's checkbox, "Also delete its transactions" (owner's answer F).
  deleteHistory: boolean;
  // The typed name, needed for any account with history, checked or not (F4).
  confirmName: string | null;
}

// Deletes one of the user's live accounts, in one database transaction:
// - missing, already deleted or someone else's: "missing";
// - no transactions and no transfers (active or archived): the row goes;
// - history, and active: "in-use" (the user archives it first, F3);
// - history, and archived: `confirmName` must match the name ignoring case and surrounding spaces, or
//   "confirm" (F4); then
//   - unchecked (F1): the account is hidden with `deleted_at`, and its entries stay;
//   - checked (F2): its sides of transfers, its transactions (fees included), the tags they leave unused,
//     and the account itself go.
// Every delete that goes ahead also deletes the account's recurring rules (unit 4.1b, Question H), their
// entries unlinked first; a refused one leaves them.
// Either way no other account's row, opening balance or transfer side changes, so no other balance
// moves. The counts are read inside the transaction; an entry added by a racing request after that read
// makes the final delete fail on a foreign key (Restrict), which rolls everything back and answers
// "in-use". The name is checked here as well as in the dialog, so a request that skips the dialog can't
// delete an account with history.
export async function deleteAccount(
  userId: string,
  id: string,
  { deleteHistory, confirmName }: DeleteAccountOptions,
): Promise<DeleteAccountResult> {
  try {
    return await db.$transaction(async (tx): Promise<DeleteAccountResult> => {
      const account = await tx.account.findFirst({
        where: { id, userId, deletedAt: null },
        select: {
          name: true,
          archivedAt: true,
          _count: { select: { transactions: true, transfersFrom: true, transfersTo: true } },
        },
      });
      if (!account) {
        return "missing";
      }
      const { transactions, transfersFrom, transfersTo } = account._count;
      if (transactions + transfersFrom + transfersTo > 0) {
        if (account.archivedAt === null) {
          return "in-use";
        }
        if (confirmName === null || !nameMatches(confirmName, account.name)) {
          return "confirm";
        }
        // Unit 4.1b (Question H): its recurring rules go with it, whichever delete is chosen; their entries
        // lose their link first, then follow the choice below.
        await deleteAccountRules(tx, userId, id);
        if (!deleteHistory) {
          await tx.account.updateMany({ where: { id, userId }, data: { deletedAt: new Date() } });
          return "deleted";
        }
        await removeAccountSides(tx, userId, id);
        await deleteAccountTransactions(tx, userId, id);
        await deleteUnusedTags(tx, userId);
      } else {
        await deleteAccountRules(tx, userId, id);
      }
      await tx.account.deleteMany({ where: { id, userId } });
      return "deleted";
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    // An entry, or a recurring rule, added by a racing request after the reads.
    if (isUsedByEntries(error) || isUsedByRules(error)) {
      return "in-use";
    }
    throw error;
  }
}
