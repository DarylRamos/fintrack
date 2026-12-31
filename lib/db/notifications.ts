import "server-only";

import { currencyDecimals, isSupportedCurrency } from "@/lib/money/currencies";
import type { BudgetAlertKind } from "@/lib/notifications/rules";
import type { NotificationFilter } from "@/lib/validation/notification";

import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";

// The only code that touches the `notifications` table (unit 6.2). Every query filters on `userId`, which always
// comes from the verified session, never from input (invariant 3), so another user's notification behaves like a
// missing one. One the user deleted (`deleted_at`) is left out of everything here; its row stays so unit 6.3 never
// raises the same alert again. Only lib/notifications/raise.ts creates them (unit 6.3). Returns plain
// strings, never Prisma objects. Not cached (invariant 9). See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Modules.

export const NOTIFICATIONS_PAGE_SIZE = 50;
// The bell's panel.
export const LATEST_NOTIFICATIONS = 5;

interface NotificationBase {
  id: string;
  // The category's name or the transaction's description, as it was when the alert was raised.
  subject: string;
  // Canonical amounts (unit 2.1): spent so far, or the transaction's own amount.
  amount: string;
  currency: string;
  read: boolean;
  // ISO timestamp.
  createdAt: string;
}

export type NotificationRecord = NotificationBase &
  (
    | {
        kind: "budget_nearing" | "budget_over";
        budgetId: string;
        limit: string;
        // "2026-12"
        month: string;
      }
    | { kind: "significant_transaction"; transactionId: string; type: "income" | "expense" }
  );

export interface NotificationPage {
  items: NotificationRecord[];
  // How many match the filter; `unread` counts them all, whatever the filter.
  total: number;
  unread: number;
  page: number;
  pageCount: number;
  // The newest one's time over every page and filter (ISO), or null with none at all: the limit of "Mark all as read".
  newestAt: string | null;
}

const recordFields = {
  id: true,
  kind: true,
  budgetId: true,
  transactionId: true,
  subject: true,
  amount: true,
  currency: true,
  limitAmount: true,
  budgetMonth: true,
  transactionType: true,
  readAt: true,
  createdAt: true,
} as const satisfies Prisma.NotificationSelect;

type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof recordFields }>;

function toRecord(row: NotificationRow): NotificationRecord {
  const decimals = isSupportedCurrency(row.currency) ? currencyDecimals(row.currency) : 2;
  const base: NotificationBase = {
    id: row.id,
    subject: row.subject,
    amount: row.amount.toFixed(decimals),
    currency: row.currency,
    read: row.readAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
  if (row.kind === "significant_transaction") {
    if (row.transactionId === null || row.transactionType === null) {
      throw new Error("A transaction notification is missing its fields.");
    }
    return { ...base, kind: row.kind, transactionId: row.transactionId, type: row.transactionType };
  }
  // The check notifications_kind_fields rules this out; it narrows the types.
  if (row.budgetId === null || row.limitAmount === null || row.budgetMonth === null) {
    throw new Error("A budget notification is missing its fields.");
  }
  return {
    ...base,
    kind: row.kind,
    budgetId: row.budgetId,
    limit: row.limitAmount.toFixed(decimals),
    month: row.budgetMonth.toISOString().slice(0, 7),
  };
}

function shownWhere(userId: string, filter: NotificationFilter) {
  const readAt = { all: undefined, unread: null, read: { not: null } }[filter];
  return { userId, deletedAt: null, readAt } satisfies Prisma.NotificationWhereInput;
}

function readPage(
  userId: string,
  page: number,
  filter: NotificationFilter,
  size = NOTIFICATIONS_PAGE_SIZE,
): Promise<NotificationRow[]> {
  return db.notification.findMany({
    where: shownWhere(userId, filter),
    select: recordFields,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * size,
    take: size,
  });
}

// One page of the user's notifications, newest first: all, or only the unread or read ones. A page past the end gives
// the last one.
export async function listNotifications(
  userId: string,
  page: number,
  filter: NotificationFilter = "all",
): Promise<NotificationPage> {
  const [requested, totals, unread] = await Promise.all([
    readPage(userId, page, filter),
    db.notification.aggregate({ where: { userId, deletedAt: null }, _count: true, _max: { createdAt: true } }),
    countUnread(userId),
  ]);
  const total = { all: totals._count, unread, read: totals._count - unread }[filter];
  const pageCount = Math.max(1, Math.ceil(total / NOTIFICATIONS_PAGE_SIZE));
  const shown = Math.min(page, pageCount);
  const rows = shown === page ? requested : await readPage(userId, shown, filter);
  return {
    items: rows.map(toRecord),
    total,
    unread,
    page: shown,
    pageCount,
    newestAt: totals._max.createdAt?.toISOString() ?? null,
  };
}

// The bell's panel: the newest unread ones, then the newest read ones while there is room; how many are unread; and
// the newest one's time (ISO) over them all, which needn't be the first item's.
export async function latestNotifications(
  userId: string,
): Promise<{ items: NotificationRecord[]; unread: number; newestAt: string | null }> {
  const [unreadRows, readRows, unread] = await Promise.all([
    readPage(userId, 1, "unread", LATEST_NOTIFICATIONS),
    readPage(userId, 1, "read", LATEST_NOTIFICATIONS),
    countUnread(userId),
  ]);
  const newest = Math.max(...[unreadRows[0], readRows[0]].map((row) => row?.createdAt.getTime() ?? -Infinity));
  return {
    items: [...unreadRows, ...readRows].slice(0, LATEST_NOTIFICATIONS).map(toRecord),
    unread,
    newestAt: Number.isFinite(newest) ? new Date(newest).toISOString() : null,
  };
}

// How many the user hasn't read (the bell).
export async function countUnread(userId: string): Promise<number> {
  return db.notification.count({ where: { userId, readAt: null, deletedAt: null } });
}

// True when the user has this notification, whether or not anything changed.
async function exists(userId: string, id: string): Promise<boolean> {
  return (await db.notification.count({ where: { id, userId, deletedAt: null } })) > 0;
}

// Marks one as read, keeping the first read time. False when it is missing, deleted or someone else's.
export async function markRead(userId: string, id: string): Promise<boolean> {
  const { count } = await db.notification.updateMany({
    where: { id, userId, readAt: null, deletedAt: null },
    data: { readAt: new Date() },
  });
  return count > 0 || exists(userId, id);
}

// Marks one as unread. False when it is missing, deleted or someone else's.
export async function markUnread(userId: string, id: string): Promise<boolean> {
  const { count } = await db.notification.updateMany({ where: { id, userId, deletedAt: null }, data: { readAt: null } });
  return count > 0;
}

// Marks every unread one raised up to `upTo` (ISO) as read, so one raised since the page was rendered stays unread.
export async function markAllRead(userId: string, upTo: string): Promise<void> {
  await db.notification.updateMany({
    where: { userId, readAt: null, deletedAt: null, createdAt: { lte: new Date(upTo) } },
    data: { readAt: new Date() },
  });
}

// Hides one for good. False when it is missing, already deleted or someone else's.
export async function deleteNotification(userId: string, id: string): Promise<boolean> {
  const { count } = await db.notification.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  return count > 0;
}

// Unit 6.3: an alert to write, its facts as they are now. `monthStart` is the budget month's first day (YYYY-MM-DD).
export type NewNotification = { subject: string; amount: string; currency: string } & (
  | { kind: BudgetAlertKind; budgetId: string; limit: string; monthStart: string }
  | { kind: "significant_transaction"; transactionId: string; type: "income" | "expense" }
);

// Which budget alerts were already raised for these budgets in one month, deleted ones included.
export async function raisedBudgetKinds(
  userId: string,
  budgetIds: readonly string[],
  monthStart: string,
): Promise<Map<string, Set<BudgetAlertKind>>> {
  const rows = await db.notification.findMany({
    where: { userId, budgetId: { in: [...budgetIds] }, budgetMonth: new Date(`${monthStart}T00:00:00.000Z`) },
    select: { budgetId: true, kind: true },
  });
  const raised = new Map<string, Set<BudgetAlertKind>>();
  for (const { budgetId, kind } of rows) {
    if (budgetId !== null && kind !== "significant_transaction") {
      raised.set(budgetId, (raised.get(budgetId) ?? new Set()).add(kind));
    }
  }
  return raised;
}

// Writes one alert. False when nothing was written: it was raised before (the unique keys, so two saves at once give
// one), or its budget or transaction is gone or someone else's (the composite foreign keys).
export async function createNotification(userId: string, alert: NewNotification): Promise<boolean> {
  const { kind, subject, amount, currency } = alert;
  const about =
    alert.kind === "significant_transaction"
      ? { transactionId: alert.transactionId, transactionType: alert.type }
      : {
          budgetId: alert.budgetId,
          limitAmount: alert.limit,
          budgetMonth: new Date(`${alert.monthStart}T00:00:00.000Z`),
        };
  try {
    const { count } = await db.notification.createMany({
      data: [{ userId, kind, subject, amount, currency, ...about }],
      skipDuplicates: true,
    });
    return count === 1;
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === "P2003") {
      return false;
    }
    throw error;
  }
}

// Unit 6.5: a budget deleted this month but kept for its earlier ones loses the alerts from `monthStart` on, inside
// lib/db/budgets.ts's transaction. Really deleted, so adding the budget again can raise them again.
export async function deleteBudgetAlertsFrom(
  tx: TxClient,
  userId: string,
  budgetId: string,
  monthStart: string,
): Promise<void> {
  await tx.notification.deleteMany({
    where: { userId, budgetId, budgetMonth: { gte: new Date(`${monthStart}T00:00:00.000Z`) } },
  });
}
