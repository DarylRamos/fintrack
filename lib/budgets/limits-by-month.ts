import type { BudgetView } from "@/lib/db/budgets";

// Which limit a budget has in a month, and what adding, editing and deleting one write (unit 6.5). A budget has one
// or more limit rows, each with a first month and an optional last one. For a month, the row with the latest first
// month that isn't after it decides: the budget exists then when that row has no last month, or hasn't ended yet. So
// at most one row applies, and nothing has to run when a month begins. Months are "2026-12" strings, which compare in
// order. Pure. See context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, Which limit a month has.

export interface BudgetLimit {
  id: string;
  from: string;
  // The last month it applies to; null carries on.
  until: string | null;
  // Unit 2.1's canonical string, with the currency's decimal places.
  limit: string;
  currency: string;
  alertPercent: number;
}

export interface BudgetPlan {
  id: string;
  category: { id: string; name: string };
  // Oldest first.
  limits: BudgetLimit[];
}

export function monthBefore(month: string): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  return index === 1
    ? `${String(year - 1).padStart(4, "0")}-12`
    : `${month.slice(0, 4)}-${String(index - 1).padStart(2, "0")}`;
}

function monthAfter(month: string): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  return index === 12
    ? `${String(year + 1).padStart(4, "0")}-01`
    : `${month.slice(0, 4)}-${String(index + 1).padStart(2, "0")}`;
}

// Every month from `from` to `to`, both included; none when `from` is after `to`.
export function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  for (let month = from; month <= to; month = monthAfter(month)) {
    months.push(month);
  }
  return months;
}

// The latest row starting in or before the month, whether or not it has ended.
function latestRow<T extends { from: string }>(rows: readonly T[], month: string): T | null {
  return rows.reduce<T | null>(
    (best, row) => (row.from <= month && (best === null || row.from > best.from) ? row : best),
    null,
  );
}

export function limitIn<T extends { from: string; until: string | null }>(rows: readonly T[], month: string): T | null {
  const row = latestRow(rows, month);
  return row !== null && (row.until === null || row.until >= month) ? row : null;
}

function toView(plan: BudgetPlan, row: BudgetLimit): BudgetView {
  return {
    id: plan.id,
    category: plan.category,
    limit: row.limit,
    currency: row.currency,
    alertPercent: row.alertPercent,
    repeats: row.until === null,
  };
}

// The budgets of a month, in the plans' order.
export function budgetsIn(plans: readonly BudgetPlan[], month: string): BudgetView[] {
  return plans.flatMap((plan) => {
    const row = limitIn(plan.limits, month);
    return row === null ? [] : [toView(plan, row)];
  });
}

// A budget as it is in `month`, or as it last was, with the month it ended. Null when it has no limit up to then.
export function budgetAsOf(plan: BudgetPlan, month: string): { budget: BudgetView; ended: string | null } | null {
  const row = latestRow(plan.limits, month);
  if (row === null) {
    return null;
  }
  return { budget: toView(plan, row), ended: row.until !== null && row.until < month ? row.until : null };
}

// The first month any budget started, or null with none.
export function firstBudgetMonth(plans: readonly BudgetPlan[]): string | null {
  return plans
    .flatMap((plan) => plan.limits.map((row) => row.from))
    .reduce<string | null>((first, from) => (first === null || from < first ? from : first), null);
}

type Row = Pick<BudgetLimit, "id" | "from" | "until">;

// What an edit in `month` writes: change that month's own row, or end the current one the month before and start
// another, so earlier months keep their limit. "missing" when the budget has no limit this month.
export type EditPlan = { kind: "missing" } | { kind: "update"; id: string } | { kind: "split"; endId: string; endMonth: string };

export function planEdit(rows: readonly Row[], month: string): EditPlan {
  const row = limitIn(rows, month);
  if (row === null) {
    return { kind: "missing" };
  }
  return row.from === month
    ? { kind: "update", id: row.id }
    : { kind: "split", endId: row.id, endMonth: monthBefore(month) };
}

// What a delete in `month` writes: the whole budget when it began this month, or else its end the month before.
export type DeletePlan =
  | { kind: "missing" }
  | { kind: "remove" }
  | { kind: "end"; removeIds: string[]; endId: string | null; endMonth: string };

export function planDelete(rows: readonly Row[], month: string): DeletePlan {
  if (limitIn(rows, month) === null) {
    return { kind: "missing" };
  }
  const earlier = rows.filter((row) => row.from < month);
  if (earlier.length === 0) {
    return { kind: "remove" };
  }
  const previous = latestRow(earlier, month);
  return {
    kind: "end",
    removeIds: rows.filter((row) => row.from >= month).map((row) => row.id),
    endId: previous !== null && (previous.until === null || previous.until >= month) ? previous.id : null,
    endMonth: monthBefore(month),
  };
}
