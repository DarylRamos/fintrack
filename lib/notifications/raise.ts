import "server-only";

import { logActionError } from "@/lib/actions/result";
import { readBudgetUsages, thisBudgetMonth } from "@/lib/budgets/read";
import { listBudgets } from "@/lib/db/budgets";
import { createNotification, type NewNotification, raisedBudgetKinds } from "@/lib/db/notifications";
import { getNotificationPreferences, type NotificationPreferences } from "@/lib/db/profiles";
import type { TransactionView } from "@/lib/db/transactions";
import { convertOnDate } from "@/lib/fx/conversion";
import { getRateLookup } from "@/lib/fx/index";

import { affectsBudget, budgetAlert, isSignificant, type SavedEntry } from "./rules";

// The one way alerts are raised (unit 6.3), after an entry is saved: from the transaction and recurring actions, and
// from the daily job. Budgets are read with the Budgets page's own figures, so an alert and the page can't disagree.
// Each alert is written once, by the table's unique keys, even when two saves meet. `userId` comes from the verified
// session, or from the rule in the daily job. See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Design.

async function budgetAlerts(
  userId: string,
  entries: readonly SavedEntry[],
  preferences: NotificationPreferences,
  now: Date,
): Promise<NewNotification[]> {
  const month = thisBudgetMonth(now);
  const categories = new Set(entries.filter((entry) => affectsBudget(entry, month)).map((entry) => entry.categoryId));
  if (!preferences.budgetAlerts || categories.size === 0) {
    return [];
  }
  const budgets = (await listBudgets(userId, month.month)).filter((budget) => categories.has(budget.category.id));
  if (budgets.length === 0) {
    return [];
  }
  const [usages, raised] = await Promise.all([
    readBudgetUsages(userId, budgets, month, preferences.currency, now),
    raisedBudgetKinds(
      userId,
      budgets.map((budget) => budget.id),
      month.from,
    ),
  ]);
  return usages.items.flatMap(({ budget, usage }): NewNotification[] => {
    const kind = budgetAlert(usage, raised.get(budget.id) ?? new Set());
    if (kind === null || usage.kind === "unavailable") {
      return [];
    }
    return [
      {
        kind,
        budgetId: budget.id,
        subject: budget.category.name,
        amount: usage.spent,
        currency: budget.currency,
        limit: usage.limit,
        monthStart: month.from,
      },
    ];
  });
}

async function significantAlerts(
  entries: readonly SavedEntry[],
  preferences: NotificationPreferences,
  now: Date,
): Promise<NewNotification[]> {
  const threshold = preferences.significantAmount;
  if (!preferences.significantAlerts || threshold === null) {
    return [];
  }
  const alerts = await Promise.all(
    entries.map(async (entry): Promise<NewNotification | null> => {
      const converted = await convertOnDate(
        getRateLookup(),
        entry.amount,
        entry.currency,
        entry.occurredOn,
        preferences.currency,
        now,
      );
      if (converted.kind === "missing") {
        return null;
      }
      if (!isSignificant(converted.kind === "same" ? entry.amount : converted.amount, threshold)) {
        return null;
      }
      return {
        kind: "significant_transaction",
        transactionId: entry.id,
        subject: entry.description,
        amount: entry.amount,
        currency: entry.currency,
        type: entry.type,
      };
    }),
  );
  return alerts.filter((alert) => alert !== null);
}

// Checks these saved entries and writes the alerts they call for. How many were new.
export async function raiseAlerts(userId: string, entries: readonly SavedEntry[], now: Date): Promise<number> {
  const preferences = await getNotificationPreferences(userId);
  const alerts = (
    await Promise.all([
      budgetAlerts(userId, entries, preferences, now),
      significantAlerts(entries, preferences, now),
    ])
  ).flat();
  const created = await Promise.all(alerts.map((alert) => createNotification(userId, alert)));
  return created.filter(Boolean).length;
}

export function savedEntry(view: TransactionView): SavedEntry {
  return {
    id: view.id,
    type: view.type,
    amount: view.amount,
    currency: view.currency,
    occurredOn: view.occurredOn,
    description: view.description,
    categoryId: view.category?.id ?? null,
  };
}

// For the Server Actions: the entry is already saved, so a failure is only logged (the error's name) and never
// reaches the user. Awaited, so the page's refresh already counts the new alert in the bell.
export async function alertAfterSave(userId: string, entry: SavedEntry): Promise<void> {
  try {
    await raiseAlerts(userId, [entry], new Date());
  } catch (error) {
    logActionError("notifications", "raiseAlerts", error);
  }
}
