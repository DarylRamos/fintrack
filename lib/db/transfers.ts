import "server-only";

import { currencyDecimals, isSupportedCurrency } from "@/lib/money/currencies";
import type { TransferValues } from "@/lib/validation/transfer";

import { checkedAttachmentCount, detachTransferAttachments } from "./attachments";
import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";
import {
  createTransferFee,
  deleteAccountFees,
  deleteTransferFee,
  deleteTransferFees,
  type TransferFee,
  updateTransferFee,
} from "./transactions";

// The only code that touches the `transfers` table (unit 2.5). A transfer is one row with two sides: the
// sent side (from_*) on the From account and the received side (to_*) on the To account (owner's answer
// F2). Its optional fee is an expense in `transactions`, linked by transfer_id and written through
// lib/db/transactions.ts's helpers in the same database transaction, so a transfer and its fee are
// always saved and deleted together (owner's answer H). Every query filters on `userId`, which always
// comes from the verified session, never from input (invariant 3); single-row ones filter on `id` and
// `userId` together, so another user's transfer looks exactly like a missing one. Whether each account
// is the user's own, in its side's currency, is the composite foreign keys' check: a violation is the
// refusal, so no read is needed. A side's account is null once that account was deleted with its
// history; such a transfer can be deleted but not edited. Returns plain strings, never Prisma objects.
// Not cached (invariant 9). See context/feature-specs/phase-2/2.5-transfers.md, Data Layer.

export interface TransferSide {
  // Null once the account was deleted with its history (F2). A deleted account kept without its history
  // (F1) is still here, with `deleted` true.
  account: { id: string; name: string; archived: boolean; deleted: boolean } | null;
  // Unit 2.1's canonical string in `currency`.
  amount: string;
  currency: string;
}

export interface TransferView {
  id: string;
  // The From side: what left the From account.
  sent: TransferSide;
  // The To side: what arrived in the To account (equal to `sent.amount` in one currency).
  received: TransferSide;
  // An expense on the From account, in the sent side's currency (Question C).
  fee: { transactionId: string; amount: string } | null;
  // The calendar date, YYYY-MM-DD.
  occurredOn: string;
  note: string | null;
  // Unit 2.7: its finished receipts, for the history's paperclip on both rows.
  attachmentCount: number;
  // When the row was entered (ISO), never shown: orders entries within a day.
  createdAt: string;
}

// Nothing was written: that side's account isn't one of the user's in that side's currency.
export interface TransferRefused {
  error: "from" | "to";
}

// The keys whose P2003 is a refusal (prisma/migrations): the two side keys, and the fee's account key
// (the fee goes on the From account, in its currency).
const REFUSALS: Readonly<Record<string, TransferRefused["error"]>> = {
  transfers_from_account_id_user_id_from_currency_fkey: "from",
  transfers_to_account_id_user_id_to_currency_fkey: "to",
  transactions_account_id_user_id_currency_fkey: "from",
};

// Which side a Prisma error refused, or null for any other error. A P2003 carries the constraint's
// name from the `pg` adapter (meta.driverAdapterError.cause.constraint.index, unit 2.4 step 1).
function refusedSide(error: unknown): TransferRefused["error"] | null {
  const prismaError = error as { code?: unknown; meta?: { driverAdapterError?: unknown } } | null;
  if (prismaError?.code !== "P2003") {
    return null;
  }
  const cause = (prismaError.meta?.driverAdapterError as { cause?: { constraint?: { index?: unknown } } } | undefined)
    ?.cause;
  const name = cause?.constraint?.index;
  return typeof name === "string" && Object.hasOwn(REFUSALS, name) ? REFUSALS[name] : null;
}

// Thrown out of a database transaction when a side is refused, so everything rolls back.
class RefusedSignal extends Error {
  constructor(readonly refused: TransferRefused) {
    super("refused");
  }
}

async function refusingSides<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const side = refusedSide(error);
    throw side ? new RefusedSignal({ error: side }) : error;
  }
}

async function orRefused<T>(work: () => Promise<T>): Promise<T | TransferRefused> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof RefusedSignal) {
      return error.refused;
    }
    throw error;
  }
}

// As lib/db/transactions.ts: a save from a laptop takes a few round trips of about 300ms each.
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

const accountFields = { select: { id: true, name: true, archivedAt: true, deletedAt: true } } as const;

const viewFields = {
  id: true,
  fromAmount: true,
  fromCurrency: true,
  toAmount: true,
  toCurrency: true,
  occurredOn: true,
  note: true,
  createdAt: true,
  fromAccount: accountFields,
  toAccount: accountFields,
  fee: { select: { id: true, amount: true } },
  _count: checkedAttachmentCount,
} as const satisfies Prisma.TransferSelect;

type TransferRow = Prisma.TransferGetPayload<{ select: typeof viewFields }>;

// A code no longer in the list (only if the list shrinks) keeps 2 decimal places, as transactions do.
function decimalsFor(currency: string): number {
  return isSupportedCurrency(currency) ? currencyDecimals(currency) : 2;
}

function sideAccount(account: TransferRow["fromAccount"]): TransferSide["account"] {
  return account
    ? { id: account.id, name: account.name, archived: account.archivedAt !== null, deleted: account.deletedAt !== null }
    : null;
}

function toView(row: TransferRow): TransferView {
  return {
    id: row.id,
    sent: {
      account: sideAccount(row.fromAccount),
      amount: row.fromAmount.toFixed(decimalsFor(row.fromCurrency)),
      currency: row.fromCurrency,
    },
    received: {
      account: sideAccount(row.toAccount),
      amount: row.toAmount.toFixed(decimalsFor(row.toCurrency)),
      currency: row.toCurrency,
    },
    fee: row.fee ? { transactionId: row.fee.id, amount: row.fee.amount.toFixed(decimalsFor(row.fromCurrency)) } : null,
    occurredOn: row.occurredOn.toISOString().slice(0, 10),
    note: row.note,
    attachmentCount: row._count.attachments,
    createdAt: row.createdAt.toISOString(),
  };
}

// A calendar date is written as that day's UTC midnight (unit 2.2).
function toDbDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function toDbData(input: TransferValues) {
  return {
    fromAccountId: input.fromAccountId,
    fromAmount: input.amount,
    fromCurrency: input.fromCurrency,
    toAccountId: input.toAccountId,
    toAmount: input.toAmount,
    toCurrency: input.toCurrency,
    occurredOn: toDbDate(input.occurredOn),
    note: input.note,
  };
}

function feeOf(input: TransferValues): TransferFee | null {
  return input.fee === null
    ? null
    : { amount: input.fee, currency: input.fromCurrency, occurredOn: input.occurredOn, accountId: input.fromAccountId };
}

async function readView(tx: TxClient, userId: string, id: string): Promise<TransferView> {
  return toView(await tx.transfer.findFirstOrThrow({ where: { id, userId }, select: viewFields }));
}

// The user's transfers with these IDs, in no particular order (unit 2.6: lib/db/history.ts picks and
// orders the IDs). Another user's ID matches nothing.
export async function getTransferViews(userId: string, ids: readonly string[]): Promise<TransferView[]> {
  if (ids.length === 0) {
    return [];
  }
  const rows = await db.transfer.findMany({ where: { userId, id: { in: [...ids] } }, select: viewFields });
  return rows.map(toView);
}

// One of the user's transfers, or null when it is missing or belongs to someone else.
export async function getTransfer(userId: string, id: string): Promise<TransferView | null> {
  const row = await db.transfer.findFirst({ where: { id, userId }, select: viewFields });
  return row ? toView(row) : null;
}

// Adds a transfer and, with a fee, its expense, in one database transaction.
export async function createTransfer(userId: string, input: TransferValues): Promise<TransferView | TransferRefused> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      const { id } = await refusingSides(() =>
        tx.transfer.create({ data: { userId, ...toDbData(input) }, select: { id: true } }),
      );
      const fee = feeOf(input);
      if (fee) {
        await refusingSides(() => createTransferFee(tx, userId, id, fee));
      }
      return readView(tx, userId, id);
    }, TRANSACTION_OPTIONS),
  );
}

// Changes one of the user's transfers and its fee (changed, added or removed) in one database
// transaction. Null when it is missing or someone else's; "incomplete" when a side's account was
// deleted with its history (nothing changes: it can only be deleted).
export async function updateTransfer(
  userId: string,
  id: string,
  input: TransferValues,
): Promise<TransferView | TransferRefused | "incomplete" | null> {
  return orRefused(() =>
    db.$transaction(async (tx): Promise<TransferView | "incomplete" | null> => {
      const { count } = await refusingSides(() =>
        tx.transfer.updateMany({
          where: { id, userId, fromAccountId: { not: null }, toAccountId: { not: null } },
          data: toDbData(input),
        }),
      );
      if (count === 0) {
        // Missing, or missing a side: only then is it read.
        return (await tx.transfer.count({ where: { id, userId } })) > 0 ? "incomplete" : null;
      }
      const fee = feeOf(input);
      if (fee) {
        await refusingSides(() => updateTransferFee(tx, userId, id, fee));
      } else {
        await deleteTransferFee(tx, userId, id);
      }
      return readView(tx, userId, id);
    }, TRANSACTION_OPTIONS),
  );
}

// Deletes one of the user's transfers whole: its fee, then the row holding both sides, in one database
// transaction (owner's answer H). Balances are computed, so both accounts revert with no other write.
// Its receipts are detached first (unit 2.7), so their files are removed next. False when it is missing
// or someone else's.
export async function deleteTransfer(userId: string, id: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await detachTransferAttachments(tx, userId, [id]);
    await deleteTransferFee(tx, userId, id);
    const { count } = await tx.transfer.deleteMany({ where: { id, userId } });
    return count > 0;
  }, TRANSACTION_OPTIONS);
}

// Removes one account's sides of its transfers, inside the caller's database transaction. Only
// lib/db/accounts.ts's deleteAccount uses it, for an account deleted with its history (owner's answer
// F2). The other account's side stays, with its amount, date and note, so no other balance moves:
// 1. the account's fees (they're its own expenses; the caller deletes its other transactions after);
// 2. the transfers whose other side is already gone, with any fee left on them, after detaching their
//    receipts (unit 2.7); a transfer that keeps its other side keeps its receipts;
// 3. the account's sides: from_account_id or to_account_id becomes null.
export async function removeAccountSides(tx: TxClient, userId: string, accountId: string): Promise<void> {
  await deleteAccountFees(tx, userId, accountId);
  const emptied = await tx.transfer.findMany({
    where: {
      userId,
      OR: [
        { fromAccountId: accountId, toAccountId: null },
        { toAccountId: accountId, fromAccountId: null },
      ],
    },
    select: { id: true },
  });
  const emptiedIds = emptied.map((row) => row.id);
  if (emptiedIds.length > 0) {
    await detachTransferAttachments(tx, userId, emptiedIds);
    await deleteTransferFees(tx, userId, emptiedIds);
    await tx.transfer.deleteMany({ where: { userId, id: { in: emptiedIds } } });
  }
  await tx.transfer.updateMany({ where: { userId, fromAccountId: accountId }, data: { fromAccountId: null } });
  await tx.transfer.updateMany({ where: { userId, toAccountId: accountId }, data: { toAccountId: null } });
}
