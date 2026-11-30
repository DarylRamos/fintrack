import "server-only";

import { z } from "zod";

import { ACCOUNT_KINDS, type AccountKind } from "@/lib/accounts/kinds";
import { currencyDecimals, isSupportedCurrency } from "@/lib/money/currencies";
import { ACCOUNTS_MAX, type AccountValues, nameMatches } from "@/lib/validation/account";

import { db, type TxClient } from "./client";
import { Prisma } from "./generated/prisma/client";
import { deleteUnusedTags } from "./tags";
import { deleteAccountTransactions } from "./transactions";

// The only code that touches the `accounts` table (unit 2.4). Every query filters on `userId`, which
// always comes from the verified session, never from input (invariant 3); single-row ones filter on `id`
// and `userId` together, so another user's account looks exactly like a missing one. Balances are
// computed in Postgres, never stored: the opening balance plus the account's income minus its expenses,
// whatever their dates. The transactions' composite foreign key (account, user, currency) keeps a used
// account's currency fixed and refuses deleting a used account (Restrict); deleting an archived account
// with its transactions removes them explicitly first (Question E2). Returns plain strings, never Prisma
// objects. Not cached (invariant 9). See context/feature-specs/2.4-accounts.md, Data Layer.

export interface AccountView {
  id: string;
  name: string;
  kind: AccountKind;
  currency: string;
  // Signed canonical strings with the currency's decimal places ("-1200.00", "0", "1500" in JPY).
  openingBalance: string;
  // Opening balance + income − expenses.
  balance: string;
  archived: boolean;
  transactionCount: number;
}

// Nothing was written: the name is taken (ignoring case, archived accounts included), the user already
// has 30 accounts, or a used account's currency would change.
export interface AccountRefused {
  error: "duplicate" | "limit" | "currency-in-use";
}

export type DeleteAccountResult = "deleted" | "in-use" | "confirm" | "missing";

const UNIQUE_NAME_INDEX = "accounts_user_id_name_key";
const TRANSACTIONS_ACCOUNT_KEY = "transactions_account_id_user_id_currency_fkey";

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

function isUsedByTransactions(error: unknown): boolean {
  return violated(error, "P2003") === TRANSACTIONS_ACCOUNT_KEY;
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
  };
}

function byName(a: AccountView, b: AccountView): number {
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

// The user's accounts with their balances and transaction counts in one query, or one account's when
// `id` is given. The join also matches on user_id, which the foreign key already guarantees.
async function readAccounts(client: TxClient | typeof db, userId: string, id?: string): Promise<AccountView[]> {
  const rows: unknown = await client.$queryRaw`
    SELECT
      a.id::text AS id,
      a.name,
      a.kind::text AS kind,
      a.currency,
      a.opening_balance::text AS opening_balance,
      (a.opening_balance + COALESCE(SUM(CASE t.type WHEN 'income' THEN t.amount ELSE -t.amount END), 0))::text AS balance,
      (a.archived_at IS NOT NULL) AS archived,
      COUNT(t.id)::int AS transaction_count
    FROM accounts a
    LEFT JOIN transactions t ON t.account_id = a.id AND t.user_id = a.user_id
    WHERE a.user_id = ${userId}::uuid ${id === undefined ? Prisma.empty : Prisma.sql`AND a.id = ${id}::uuid`}
    GROUP BY a.id`;
  return z.array(accountRowSchema).parse(rows).map(toView);
}

// The user's accounts: active ones first, then archived ones, each alphabetical ignoring case.
export async function listAccounts(userId: string): Promise<AccountView[]> {
  const accounts = await readAccounts(db, userId);
  return [...accounts.filter((a) => !a.archived).sort(byName), ...accounts.filter((a) => a.archived).sort(byName)];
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
      if ((await tx.account.count({ where: { userId } })) >= ACCOUNTS_MAX) {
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
    ({ count } = await db.account.updateMany({ where: { id, userId }, data: toDbData(input) }));
  } catch (error) {
    if (isDuplicateName(error)) {
      return { error: "duplicate" };
    }
    if (isUsedByTransactions(error)) {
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
  const { count } = archived
    ? await db.account.updateMany({ where: { id, userId, archivedAt: null }, data: { archivedAt: new Date() } })
    : await db.account.updateMany({ where: { id, userId }, data: { archivedAt: null } });
  if (count > 0) {
    return true;
  }
  // Archiving an account that is already archived is a success, not a missing account.
  return archived && (await db.account.count({ where: { id, userId } })) > 0;
}

// Deletes one of the user's accounts, in one database transaction:
// - missing or someone else's: "missing";
// - no transactions (active or archived): deleted;
// - transactions, and active: "in-use" (the user archives it first);
// - transactions, and archived (Question E2): `confirmName` must match the name ignoring case and
//   surrounding spaces, or "confirm"; then its transactions, the tags they leave unused, and the account.
// The count is read inside the transaction, so a transaction saved meanwhile is deleted too. A
// transaction added by a racing request after that read makes the final delete fail on the foreign key
// (Restrict), which rolls everything back and answers "in-use". The name check runs here as well as in
// the dialog, so a request that skips the dialog can't delete history.
export async function deleteAccount(
  userId: string,
  id: string,
  confirmName: string | null,
): Promise<DeleteAccountResult> {
  try {
    return await db.$transaction(async (tx): Promise<DeleteAccountResult> => {
      const account = await tx.account.findFirst({
        where: { id, userId },
        select: { name: true, archivedAt: true, _count: { select: { transactions: true } } },
      });
      if (!account) {
        return "missing";
      }
      if (account._count.transactions > 0) {
        if (account.archivedAt === null) {
          return "in-use";
        }
        if (confirmName === null || !nameMatches(confirmName, account.name)) {
          return "confirm";
        }
        await deleteAccountTransactions(tx, userId, id);
        await deleteUnusedTags(tx, userId);
      }
      await tx.account.deleteMany({ where: { id, userId } });
      return "deleted";
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (isUsedByTransactions(error)) {
      return "in-use";
    }
    throw error;
  }
}
