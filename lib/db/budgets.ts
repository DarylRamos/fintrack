import "server-only";

import { convertLimit } from "@/lib/budgets/limits";
import { currencyDecimals, isSupportedCurrency, type CurrencyCode } from "@/lib/money/currencies";
import { type BudgetPlan, budgetAsOf, budgetsIn, limitIn, planDelete, planEdit } from "@/lib/budgets/limits-by-month";
import type { BudgetValues } from "@/lib/validation/budget";

import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";
import { deleteBudgetAlertsFrom } from "./notifications";
import { lockPreferredCurrency } from "./profiles";

// The only code that touches the `budgets` (unit 6.1) and `budget_limits` (unit 6.5) tables. Every query filters on `userId`, which always
// comes from the verified session, never from input (invariant 3); single-row reads and writes filter on `id`
// and `userId` together, so another user's budget looks exactly like a missing one. Whether the category is one
// of the user's own expense categories is the composite foreign key's check, and one budget per category is the
// unique key's (a violation is the refusal, with no read first). The limit is always in the preferred currency
// (Question C, Alternative): a save reads it under a lock on the profile row and refuses a limit in any
// other; changing it converts every limit (convertBudgetLimits, called by lib/db/profiles.ts). That lock also puts one
// user's budget writes in line, so two tabs can't leave two answers for a month. A write takes this month
// ("2026-12") and never changes an earlier one; which row a month uses, and what a write does, is
// lib/budgets/limits-by-month.ts. Usage is never
// stored. Returns plain strings, never Prisma objects. Not cached (invariant 9). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Modules, and
// 6.5-monthly-budgets-and-year-chart.md.

export interface BudgetView {
  id: string;
  category: { id: string; name: string };
  // Unit 2.1's canonical string, with the currency's decimal places.
  limit: string;
  currency: string;
  alertPercent: number;
  // Whether this limit carries into later months.
  repeats: boolean;
}

// Nothing was written: the category isn't one of the user's expense categories ("category"), it already has a
// budget this month ("taken"), or the limit's currency is no longer the preferred one ("currency", another tab changed it).
export interface BudgetRefused {
  error: "category" | "taken" | "currency";
}

// EUR→old and EUR→new currency (lib/fx/rates.ts's Conversion legs).
export interface LimitRates {
  fromRate: string;
  toRate: string;
}

const CATEGORY_KEY = "budgets_category_id_user_id_category_type_fkey";
const ONE_PER_CATEGORY_KEY = "budgets_user_id_category_id_key";

// Interactive transactions time out after 5 seconds by default; each round trip from a laptop to the pooler
// takes about 300ms (as the other modules).
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

// The constraint a Prisma error names, for P2002 and P2003 (the `pg` adapter puts it in meta.driverAdapterError,
// unit 2.4 step 1), or null for any other error.
function violated(error: unknown): string | null {
  const prismaError = error as { code?: unknown; meta?: { driverAdapterError?: unknown } } | null;
  if (prismaError?.code !== "P2002" && prismaError?.code !== "P2003") {
    return null;
  }
  const cause = (prismaError.meta?.driverAdapterError as { cause?: { constraint?: { index?: unknown } } } | undefined)
    ?.cause;
  const name = cause?.constraint?.index;
  return typeof name === "string" ? name : null;
}

// Thrown out of a database transaction to roll it back and return a refusal.
class Refusal extends Error {
  constructor(readonly refused: BudgetRefused) {
    super("refused");
  }
}

async function refusingKeys<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const name = violated(error);
    if (name === CATEGORY_KEY) {
      throw new Refusal({ error: "category" });
    }
    if (name === ONE_PER_CATEGORY_KEY) {
      throw new Refusal({ error: "taken" });
    }
    throw error;
  }
}

async function orRefused<T>(work: () => Promise<T>): Promise<T | BudgetRefused> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Refusal) {
      return error.refused;
    }
    throw error;
  }
}

const planFields = {
  id: true,
  category: { select: { id: true, name: true } },
  limits: {
    select: { id: true, fromMonth: true, untilMonth: true, limitAmount: true, currency: true, alertPercent: true },
    orderBy: { fromMonth: "asc" },
  },
} as const satisfies Prisma.BudgetSelect;

type PlanRow = Prisma.BudgetGetPayload<{ select: typeof planFields }>;

const rowFields = { id: true, fromMonth: true, untilMonth: true } as const satisfies Prisma.BudgetLimitSelect;

function decimalsOf(currency: string): number {
  return isSupportedCurrency(currency) ? currencyDecimals(currency) : 2;
}

// A month's first day, as the date columns hold it, and back.
function toDate(month: string): Date {
  return new Date(`${month}-01T00:00:00.000Z`);
}

function toMonth(date: Date): string {
  return date.toISOString().slice(0, 7);
}

function monthsOf(row: { id: string; fromMonth: Date; untilMonth: Date | null }) {
  return { id: row.id, from: toMonth(row.fromMonth), until: row.untilMonth === null ? null : toMonth(row.untilMonth) };
}

// Prisma reads each relation with its own statement, so a category deleted between them comes back null
// although the schema requires it (categories can't be deleted until Phase 14); such a budget reads as missing.
function toPlan(row: PlanRow): BudgetPlan | null {
  if ((row.category as PlanRow["category"] | null) === null) {
    return null;
  }
  return {
    id: row.id,
    category: { id: row.category.id, name: row.category.name },
    limits: row.limits.map((limit) => ({
      ...monthsOf(limit),
      limit: limit.limitAmount.toFixed(decimalsOf(limit.currency)),
      currency: limit.currency,
      alertPercent: limit.alertPercent,
    })),
  };
}

// A new or changed limit row, from `month` on or for it alone.
function toLimitData(values: BudgetValues, month: string) {
  return {
    limitAmount: values.amount,
    currency: values.currency,
    alertPercent: values.alertPercent,
    untilMonth: values.repeats ? null : toDate(month),
  };
}

// Refuses a limit in a currency other than the preferred one, read under the profile row's lock.
async function checkCurrency(tx: TxClient, userId: string, currency: CurrencyCode): Promise<void> {
  if ((await lockPreferredCurrency(tx, userId, "update")) !== currency) {
    throw new Refusal({ error: "currency" });
  }
}

// All of the user's budgets with every limit they have had, by category name.
export async function listBudgetPlans(userId: string): Promise<BudgetPlan[]> {
  const rows = await db.budget.findMany({ where: { userId }, select: planFields });
  return rows
    .map(toPlan)
    .filter((plan): plan is BudgetPlan => plan !== null)
    .sort((a, b) => a.category.name.localeCompare(b.category.name, "en", { sensitivity: "base" }));
}

// The user's budgets in a month ("2026-12"), by category name (the page orders them by usage).
export async function listBudgets(userId: string, month: string): Promise<BudgetView[]> {
  return budgetsIn(await listBudgetPlans(userId), month);
}

// One of the user's budgets as it is in `month`, or as it last was with the month it ended. Null when it is missing or
// someone else's.
export async function getBudget(
  userId: string,
  id: string,
  month: string,
): Promise<{ budget: BudgetView; ended: string | null } | null> {
  const row = await db.budget.findFirst({ where: { id, userId }, select: planFields });
  const plan = row ? toPlan(row) : null;
  return plan ? budgetAsOf(plan, month) : null;
}

// How many budgets the user has, ended ones included: their limits are converted too (the Profile page's helper).
export async function countBudgets(userId: string): Promise<number> {
  return db.budget.count({ where: { userId } });
}

async function readView(tx: TxClient, userId: string, id: string, month: string): Promise<BudgetView> {
  const plan = toPlan(await tx.budget.findFirstOrThrow({ where: { id, userId }, select: planFields }));
  const found = plan && budgetAsOf(plan, month);
  if (!found) {
    throw new Error("A saved budget has no limit.");
  }
  return found.budget;
}

// Adds a budget from `month` on, or for that month alone. A category whose budget has ended takes it up again.
export async function createBudget(
  userId: string,
  values: BudgetValues,
  month: string,
): Promise<BudgetView | BudgetRefused> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      await checkCurrency(tx, userId, values.currency);
      const existing = await tx.budget.findUnique({
        where: { userId_categoryId: { userId, categoryId: values.categoryId } },
        select: { id: true, limits: { select: rowFields } },
      });
      if (existing && limitIn(existing.limits.map(monthsOf), month) !== null) {
        throw new Refusal({ error: "taken" });
      }
      const id =
        existing?.id ??
        (
          await refusingKeys(() =>
            tx.budget.create({
              data: { userId, categoryId: values.categoryId, categoryType: "expense" },
              select: { id: true },
            }),
          )
        ).id;
      await tx.budgetLimit.create({
        data: { userId, budgetId: id, fromMonth: toDate(month), ...toLimitData(values, month) },
      });
      return readView(tx, userId, id, month);
    }, TRANSACTION_OPTIONS),
  );
}

// Changes one of the user's budgets from `month` on and returns it; earlier months keep their limit. Null when it is
// missing, someone else's, already ended, or the values name another category (a budget's category is fixed).
export async function updateBudget(
  userId: string,
  id: string,
  values: BudgetValues,
  month: string,
): Promise<BudgetView | BudgetRefused | null> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      await checkCurrency(tx, userId, values.currency);
      const rows = await tx.budgetLimit.findMany({
        where: { budgetId: id, userId, budget: { categoryId: values.categoryId } },
        select: rowFields,
      });
      const plan = planEdit(rows.map(monthsOf), month);
      if (plan.kind === "missing") {
        return null;
      }
      const data = toLimitData(values, month);
      if (plan.kind === "update") {
        await tx.budgetLimit.updateMany({ where: { id: plan.id, userId }, data });
      } else {
        await tx.budgetLimit.updateMany({ where: { id: plan.endId, userId }, data: { untilMonth: toDate(plan.endMonth) } });
        await tx.budgetLimit.create({ data: { userId, budgetId: id, fromMonth: toDate(month), ...data } });
      }
      return readView(tx, userId, id, month);
    }, TRANSACTION_OPTIONS),
  );
}

// Deletes one of the user's budgets from `month` on: all of it, with its alerts, when it began then; otherwise it ends
// the month before, and only that month's alerts go. Transactions are untouched. False when it is missing, someone
// else's or already ended.
export async function deleteBudget(userId: string, id: string, month: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockPreferredCurrency(tx, userId, "update");
    const rows = await tx.budgetLimit.findMany({ where: { budgetId: id, userId }, select: rowFields });
    const plan = planDelete(rows.map(monthsOf), month);
    if (plan.kind === "missing") {
      return false;
    }
    if (plan.kind === "remove") {
      await tx.budget.deleteMany({ where: { id, userId } });
      return true;
    }
    await tx.budgetLimit.deleteMany({ where: { id: { in: plan.removeIds }, userId } });
    if (plan.endId !== null) {
      await tx.budgetLimit.updateMany({ where: { id: plan.endId, userId }, data: { untilMonth: toDate(plan.endMonth) } });
    }
    await deleteBudgetAlertsFrom(tx, userId, id, `${month}-01`);
    return true;
  }, TRANSACTION_OPTIONS);
}

export type LimitsConverted = { converted: number } | { error: "no-rate" } | { error: "too-large"; category: string };

// Unit 6.1 (Question C, Alternative): every budget limit of the user's in `from`, past months' too (unit 6.5), converted into `to`, inside
// lib/db/profiles.ts's saveProfile transaction, which holds the profile row's lock. Nothing is written unless
// every limit converts: with budgets and no `rates` it is "no-rate"; a limit too large to store names its
// category. One UPDATE writes them all. Alert levels are unchanged.
export async function convertBudgetLimits(
  tx: TxClient,
  userId: string,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: LimitRates | null,
): Promise<LimitsConverted> {
  const rows = await tx.budgetLimit.findMany({
    where: { userId, currency: from },
    select: { id: true, limitAmount: true, budget: { select: { category: { select: { name: true } } } } },
  });
  if (rows.length === 0) {
    return { converted: 0 };
  }
  if (rates === null) {
    return { error: "no-rate" };
  }
  const ids: string[] = [];
  const amounts: string[] = [];
  for (const row of rows) {
    const result = convertLimit(row.limitAmount.toFixed(currencyDecimals(from)), rates.fromRate, rates.toRate, to);
    if (!result.ok) {
      return { error: "too-large", category: row.budget.category.name };
    }
    ids.push(row.id);
    amounts.push(result.amount);
  }
  await tx.$executeRaw`
    UPDATE budget_limits AS b SET limit_amount = v.amount::numeric, currency = ${to}, updated_at = now()
    FROM unnest(${ids}::uuid[], ${amounts}::text[]) AS v(id, amount)
    WHERE b.id = v.id AND b.user_id = ${userId}::uuid AND b.currency = ${from}`;
  return { converted: rows.length };
}
