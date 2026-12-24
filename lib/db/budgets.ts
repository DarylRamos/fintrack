import "server-only";

import { convertLimit } from "@/lib/budgets/limits";
import { currencyDecimals, isSupportedCurrency, type CurrencyCode } from "@/lib/money/currencies";
import type { BudgetValues } from "@/lib/validation/budget";

import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";
import { lockPreferredCurrency } from "./profiles";

// The only code that touches the `budgets` table (unit 6.1). Every query filters on `userId`, which always
// comes from the verified session, never from input (invariant 3); single-row reads and writes filter on `id`
// and `userId` together, so another user's budget looks exactly like a missing one. Whether the category is one
// of the user's own expense categories is the composite foreign key's check, and one budget per category is the
// unique key's (a violation is the refusal, with no read first). The limit is always in the preferred currency
// (Question C, Alternative): a save reads it under a share lock on the profile row and refuses a limit in any
// other; changing it converts every limit (convertBudgetLimits, called by lib/db/profiles.ts). Usage is never
// stored. Returns plain strings, never Prisma objects. Not cached (invariant 9). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Modules.

export interface BudgetView {
  id: string;
  category: { id: string; name: string };
  // Unit 2.1's canonical string, with the currency's decimal places.
  limit: string;
  currency: string;
  alertPercent: number;
}

// Nothing was written: the category isn't one of the user's expense categories ("category"), it already has a
// budget ("taken"), or the limit's currency is no longer the preferred one ("currency", another tab changed it).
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

const viewFields = {
  id: true,
  category: { select: { id: true, name: true } },
  limitAmount: true,
  currency: true,
  alertPercent: true,
} as const satisfies Prisma.BudgetSelect;

type BudgetRow = Prisma.BudgetGetPayload<{ select: typeof viewFields }>;

function decimalsOf(currency: string): number {
  return isSupportedCurrency(currency) ? currencyDecimals(currency) : 2;
}

function toView(row: BudgetRow): BudgetView {
  return {
    id: row.id,
    category: { id: row.category.id, name: row.category.name },
    limit: row.limitAmount.toFixed(decimalsOf(row.currency)),
    currency: row.currency,
    alertPercent: row.alertPercent,
  };
}

// Prisma reads each relation with its own statement, so a category deleted between them comes back null
// although the schema requires it (categories can't be deleted until Phase 14); such a budget reads as missing.
function toViewIfWhole(row: BudgetRow): BudgetView | null {
  return (row.category as BudgetRow["category"] | null) === null ? null : toView(row);
}

function byCategoryName(a: BudgetView, b: BudgetView): number {
  return a.category.name.localeCompare(b.category.name, "en", { sensitivity: "base" });
}

function toDbData(values: BudgetValues) {
  return {
    categoryId: values.categoryId,
    categoryType: "expense" as const,
    limitAmount: values.amount,
    currency: values.currency,
    alertPercent: values.alertPercent,
  };
}

// Refuses a limit in a currency other than the preferred one, read under a share lock on the profile row.
async function checkCurrency(tx: TxClient, userId: string, currency: CurrencyCode): Promise<void> {
  if ((await lockPreferredCurrency(tx, userId, "share")) !== currency) {
    throw new Refusal({ error: "currency" });
  }
}

// The user's budgets, by category name (the page orders them by usage).
export async function listBudgets(userId: string): Promise<BudgetView[]> {
  const rows = await db.budget.findMany({ where: { userId }, select: viewFields });
  return rows
    .map(toViewIfWhole)
    .filter((view): view is BudgetView => view !== null)
    .sort(byCategoryName);
}

// One of the user's budgets, or null when it is missing or someone else's.
export async function getBudget(userId: string, id: string): Promise<BudgetView | null> {
  const row = await db.budget.findFirst({ where: { id, userId }, select: viewFields });
  return row ? toViewIfWhole(row) : null;
}

// How many budgets the user has (the Profile page's currency helper).
export async function countBudgets(userId: string): Promise<number> {
  return db.budget.count({ where: { userId } });
}

// Adds a budget.
export async function createBudget(userId: string, values: BudgetValues): Promise<BudgetView | BudgetRefused> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      await checkCurrency(tx, userId, values.currency);
      const row = await refusingKeys(() =>
        tx.budget.create({ data: { userId, ...toDbData(values) }, select: viewFields }),
      );
      return toView(row);
    }, TRANSACTION_OPTIONS),
  );
}

// Changes one of the user's budgets and returns it, or null when it is missing or someone else's.
export async function updateBudget(
  userId: string,
  id: string,
  values: BudgetValues,
): Promise<BudgetView | BudgetRefused | null> {
  return orRefused(() =>
    db.$transaction(async (tx) => {
      await checkCurrency(tx, userId, values.currency);
      const { count } = await refusingKeys(() =>
        tx.budget.updateMany({ where: { id, userId }, data: toDbData(values) }),
      );
      if (count === 0) {
        return null;
      }
      return toView(await tx.budget.findFirstOrThrow({ where: { id, userId }, select: viewFields }));
    }, TRANSACTION_OPTIONS),
  );
}

// Deletes one of the user's budgets. Transactions are untouched. False when it is missing or someone else's.
export async function deleteBudget(userId: string, id: string): Promise<boolean> {
  const { count } = await db.budget.deleteMany({ where: { id, userId } });
  return count > 0;
}

export type LimitsConverted = { converted: number } | { error: "no-rate" } | { error: "too-large"; category: string };

// Unit 6.1 (Question C, Alternative): every budget of the user's in `from` converted into `to`, inside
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
  const rows = await tx.budget.findMany({
    where: { userId, currency: from },
    select: { id: true, limitAmount: true, category: { select: { name: true } } },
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
      return { error: "too-large", category: row.category.name };
    }
    ids.push(row.id);
    amounts.push(result.amount);
  }
  await tx.$executeRaw`
    UPDATE budgets AS b SET limit_amount = v.amount::numeric, currency = ${to}, updated_at = now()
    FROM unnest(${ids}::uuid[], ${amounts}::text[]) AS v(id, amount)
    WHERE b.id = v.id AND b.user_id = ${userId}::uuid AND b.currency = ${from}`;
  return { converted: rows.length };
}
