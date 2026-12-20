import "server-only";

import { z } from "zod";

import type { HistorySum } from "@/lib/fx/conversion";
import type { HistoryFilters } from "@/lib/validation/history";

import { db } from "./client";
import { Prisma } from "./generated/prisma/client";
import { getTransactionViews, type TransactionView } from "./transactions";
import { getTransferViews, type TransferView } from "./transfers";

// The transaction history (unit 2.6): one read across `transactions` and `transfers`, ordered and paged
// together, which no single table's module can do. This module only reads; every write stays in
// transactions.ts and transfers.ts, and the rows' views are built by those modules. Every query filters on
// `userId`, which always comes from the verified session (invariant 3), and the page passes only the
// user's own IDs as filters (lib/validation/history.ts's ownFilters), so a slip could only match nothing.
// Not cached (invariant 9). See context/feature-specs/phase-2/2.6-transaction-history-filters.md, Data Layer.
//
// Step 1, one `$queryRaw`, picks the page's rows: a UNION ALL of transactions, sent sides and received
// sides (a side whose account was deleted with its history has no row), each part filtered on its own
// columns. Newest date first, then the newest entry; a transfer's sent row, its received row, then its fee
// (a fee is sorted by its transfer's entry time: Prisma sets created_at per row, so the fee's own is a few
// milliseconds later, found while building 2.6); exact ties broken by ID, keeping a transfer's rows
// together. It returns only each row's kind, ID, side and the total, never amounts, names or notes.
// Step 2 reads those rows' views in parallel and puts them back in step 1's order.

export type { HistoryFilters, HistoryType } from "@/lib/validation/history";

export type TransferSideName = "sent" | "received";

export type HistoryRow =
  | { kind: "transaction"; transaction: TransactionView }
  | { kind: "transfer"; side: TransferSideName; transfer: TransferView };

export interface HistoryPage {
  rows: HistoryRow[];
  // Rows matching the filters, on every page (a transfer's two rows count as two).
  total: number;
  // The page shown: the one asked for, or the last one when that is past the end.
  page: number;
  // At least 1.
  pageCount: number;
}

export const HISTORY_PAGE_SIZE = 50;

// One group of the dashboard's category sums (unit 5.2): incomes or expenses of one category (null: none) in
// one currency on one date.
export interface CategorySum {
  type: "income" | "expense";
  categoryId: string | null;
  categoryName: string | null;
  currency: string;
  occurredOn: string;
  amount: string;
  count: number;
}

const orderRowSchema = z.object({
  kind: z.enum(["transaction", "transfer"]),
  id: z.uuid(),
  side: z.enum(["sent", "received"]).nullable(),
  total: z.number().int().nonnegative(),
});

type OrderRow = z.infer<typeof orderRowSchema>;

function and(condition: Prisma.Sql | null): Prisma.Sql {
  return condition ? Prisma.sql`AND ${condition}` : Prisma.empty;
}

// Each condition is a bound parameter; `Prisma.empty` leaves one out. Search uses strpos on lower-cased
// text, so `%`, `_` and `\` in it are plain characters, never wildcards.
function dateConditions(alias: Prisma.Sql, filters: HistoryFilters): Prisma.Sql {
  return Prisma.sql`${and(filters.from === null ? null : Prisma.sql`${alias}.occurred_on >= ${filters.from}::date`)}
    ${and(filters.to === null ? null : Prisma.sql`${alias}.occurred_on <= ${filters.to}::date`)}`;
}

function searchCondition(column: Prisma.Sql, search: string | null): Prisma.Sql {
  return and(search === null ? null : Prisma.sql`strpos(lower(${column}), lower(${search})) > 0`);
}

// The filters' conditions on `transactions t`, shared by the page's order (transactionPart) and the totals
// (sumHistory, unit 3.3), so the totals always cover exactly the rows the list shows.
function transactionConditions(userId: string, filters: HistoryFilters): Prisma.Sql {
  const t = Prisma.raw("t");
  const type = filters.type === "expense" || filters.type === "income" ? filters.type : null;
  return Prisma.sql`t.user_id = ${userId}::uuid
      ${and(type === null ? null : Prisma.sql`t.type::text = ${type}`)}
      ${and(filters.accountId === null ? null : Prisma.sql`t.account_id = ${filters.accountId}::uuid`)}
      ${and(filters.categoryId === null ? null : Prisma.sql`t.category_id = ${filters.categoryId}::uuid`)}
      ${and(
        filters.tagId === null
          ? null
          : Prisma.sql`EXISTS (SELECT 1 FROM transaction_tags tt
              WHERE tt.transaction_id = t.id AND tt.user_id = ${userId}::uuid AND tt.tag_id = ${filters.tagId}::uuid)`,
      )}
      ${dateConditions(t, filters)}
      ${searchCondition(Prisma.sql`t.description`, filters.search)}`;
}

function transactionPart(userId: string, filters: HistoryFilters): Prisma.Sql {
  return Prisma.sql`
    SELECT 'transaction' AS kind, t.id, NULL::text AS side, t.occurred_on,
      COALESCE(ft.created_at, t.created_at) AS created_at, COALESCE(t.transfer_id, t.id) AS grp, 2 AS ord
    FROM transactions t
    LEFT JOIN transfers ft ON ft.id = t.transfer_id AND ft.user_id = ${userId}::uuid
    WHERE ${transactionConditions(userId, filters)}`;
}

function sidePart(userId: string, filters: HistoryFilters, side: TransferSideName): Prisma.Sql {
  const x = Prisma.raw("x");
  const account = side === "sent" ? Prisma.raw("x.from_account_id") : Prisma.raw("x.to_account_id");
  return Prisma.sql`
    SELECT 'transfer' AS kind, x.id, ${side}::text AS side, x.occurred_on, x.created_at,
      x.id AS grp, ${side === "sent" ? 0 : 1}::int AS ord
    FROM transfers x
    WHERE x.user_id = ${userId}::uuid AND ${account} IS NOT NULL
      ${and(filters.accountId === null ? null : Prisma.sql`${account} = ${filters.accountId}::uuid`)}
      ${dateConditions(x, filters)}
      ${searchCondition(Prisma.sql`x.note`, filters.search)}`;
}

// The parts the filters allow: Type rules parts out, and transfers have no category or tags.
function parts(userId: string, filters: HistoryFilters): Prisma.Sql[] {
  const list: Prisma.Sql[] = [];
  if (filters.type !== "transfer") {
    list.push(transactionPart(userId, filters));
  }
  const transfers = filters.type === null || filters.type === "transfer";
  if (transfers && filters.categoryId === null && filters.tagId === null) {
    list.push(sidePart(userId, filters, "sent"), sidePart(userId, filters, "received"));
  }
  return list;
}

async function readOrder(userId: string, filters: HistoryFilters, page: number): Promise<OrderRow[]> {
  const union = parts(userId, filters);
  if (union.length === 0) {
    return [];
  }
  const rows: unknown = await db.$queryRaw`
    SELECT h.kind, h.id::text AS id, h.side, (count(*) OVER ())::int AS total
    FROM (${Prisma.join(union, " UNION ALL ")}) h
    ORDER BY h.occurred_on DESC, h.created_at DESC, h.grp DESC, h.ord, h.id DESC
    LIMIT ${HISTORY_PAGE_SIZE} OFFSET ${(page - 1) * HISTORY_PAGE_SIZE}`;
  return z.array(orderRowSchema).parse(rows);
}

function pageCountFor(total: number): number {
  return Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
}

// One page of the user's history, newest first. A page past the end (rows deleted since, or a typed
// address) gives the last page: page 1 is read for the total, then the last page when it differs.
export async function listHistory(userId: string, filters: HistoryFilters, page: number): Promise<HistoryPage> {
  let shown = Math.max(1, Math.floor(page));
  let order = await readOrder(userId, filters, shown);
  if (order.length === 0 && shown > 1) {
    order = await readOrder(userId, filters, 1);
    shown = 1;
    const last = pageCountFor(order[0]?.total ?? 0);
    if (last > 1) {
      order = await readOrder(userId, filters, last);
      shown = last;
    }
  }
  const total = order[0]?.total ?? 0;

  const transactionIds = order.filter((row) => row.kind === "transaction").map((row) => row.id);
  const transferIds = [...new Set(order.filter((row) => row.kind === "transfer").map((row) => row.id))];
  const [transactions, transfers] = await Promise.all([
    getTransactionViews(userId, transactionIds),
    getTransferViews(userId, transferIds),
  ]);
  const transactionById = new Map(transactions.map((view) => [view.id, view]));
  const transferById = new Map(transfers.map((view) => [view.id, view]));

  // A row deleted between the two steps is left out, and so is a transfer side whose account was deleted
  // with its history in between (Prisma reads each relation with its own statement): a side without its
  // account has no row, as step 1's rule says.
  const rows: HistoryRow[] = [];
  for (const row of order) {
    if (row.kind === "transaction") {
      const transaction = transactionById.get(row.id);
      if (transaction) {
        rows.push({ kind: "transaction", transaction });
      }
    } else {
      const transfer = transferById.get(row.id);
      if (transfer && row.side !== null && transfer[row.side].account !== null) {
        rows.push({ kind: "transfer", side: row.side, transfer });
      }
    }
  }
  return { rows, total, page: shown, pageCount: pageCountFor(total) };
}

const sumRowSchema = z.object({
  type: z.enum(["income", "expense"]),
  currency: z.string().regex(/^[A-Z]{3}$/),
  occurred_on: z.iso.date(),
  // numeric's own text: a sum of numeric(19, 4) amounts ("1234.5000"), never a float.
  amount: z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/),
  count: z.number().int().positive(),
});

// The sums behind the history's totals (unit 3.3): the incomes and expenses matching the same filters as
// listHistory, on every page, grouped by type, currency and date, so each group converts at its date's
// rate exactly as its rows would. Transfer fees are expenses and count; transfer sides never do, and a
// Type of Transfer has no sums. Only sums and counts leave the query, never rows.
export async function sumHistory(userId: string, filters: HistoryFilters): Promise<HistorySum[]> {
  if (filters.type === "transfer") {
    return [];
  }
  const rows: unknown = await db.$queryRaw`
    SELECT t.type::text AS type, t.currency::text AS currency, to_char(t.occurred_on, 'YYYY-MM-DD') AS occurred_on,
      sum(t.amount)::text AS amount, count(*)::int AS count
    FROM transactions t
    WHERE ${transactionConditions(userId, filters)}
    GROUP BY t.type, t.currency, t.occurred_on`;
  return z
    .array(sumRowSchema)
    .parse(rows)
    .map((row) => ({
      type: row.type,
      currency: row.currency,
      occurredOn: row.occurred_on,
      amount: row.amount,
      count: row.count,
    }));
}

const categorySumRowSchema = sumRowSchema.extend({
  category_id: z.uuid().nullable(),
  category_name: z.string().nullable(),
});

// The sums by category behind the dashboard's category charts (unit 5.2): the same conditions as sumHistory
// (so a chart and its card can't disagree), grouped by type, category, currency and date. The category's name
// comes from the user's own categories; an entry with no category (every transfer fee among them) has null
// for both. Only sums and counts leave the query, never rows.
export async function sumByCategory(userId: string, filters: HistoryFilters): Promise<CategorySum[]> {
  if (filters.type === "transfer") {
    return [];
  }
  const rows: unknown = await db.$queryRaw`
    SELECT t.type::text AS type, t.category_id::text AS category_id, c.name AS category_name,
      t.currency::text AS currency, to_char(t.occurred_on, 'YYYY-MM-DD') AS occurred_on,
      sum(t.amount)::text AS amount, count(*)::int AS count
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = ${userId}::uuid
    WHERE ${transactionConditions(userId, filters)}
    GROUP BY t.type, t.category_id, c.name, t.currency, t.occurred_on`;
  return z
    .array(categorySumRowSchema)
    .parse(rows)
    .map((row) => ({
      type: row.type,
      categoryId: row.category_id,
      categoryName: row.category_id === null ? null : row.category_name,
      currency: row.currency,
      occurredOn: row.occurred_on,
      amount: row.amount,
      count: row.count,
    }));
}

// The date of the user's earliest income or expense (YYYY-MM-DD), or null with none: where the dashboard's
// month and year lists and All time begin (unit 5.1, revision 1). Every account counts, archived ones and the
// history of deleted ones, as in the figures; transfer sides don't (they never change the figures). One
// `min` on the (user_id, occurred_on) index.
export async function earliestEntryDate(userId: string): Promise<string | null> {
  const result = await db.transaction.aggregate({ where: { userId }, _min: { occurredOn: true } });
  const earliest = result._min.occurredOn;
  return earliest === null ? null : earliest.toISOString().slice(0, 10);
}
