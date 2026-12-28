import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import { requireUser } from "@/lib/auth/session";
import { readBudgetUsages, thisBudgetMonth } from "@/lib/budgets/read";
import { alertAmount } from "@/lib/budgets/usage";
import { getBudget, listBudgets } from "@/lib/db/budgets";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { historyHref } from "@/lib/history/params";
import { isSupportedCurrency } from "@/lib/money/currencies";
import { budgetIdSchema } from "@/lib/validation/budget";
import { EMPTY_FILTERS } from "@/lib/validation/history";

import { BudgetDetailsView } from "./budget-details-view";
import { leftOutText } from "./budget-text";

// A budget's own page, header included (unit 6.1): its category is the title, so the whole page is read at
// request time behind Suspense, with the breadcrumb up to Budgets in the skeleton. The Edit dialog's categories
// (the budget's own plus the expense categories without a budget) are read in parallel with the budget; then
// this month's usage for its category alone. A malformed, missing or other user's ID is a 404.

const PARENT = { title: "Budgets", href: "/budgets" };

async function BudgetDetailsContent({ id }: { id: string }) {
  const user = await requireUser();
  const parsedId = budgetIdSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }
  const now = new Date();
  const [budget, budgets, categories, { preferredCurrency }] = await Promise.all([
    getBudget(user.userId, parsedId.data),
    listBudgets(user.userId),
    listCategories(user.userId),
    getProfile(user.userId),
  ]);
  if (!budget) {
    notFound();
  }
  const month = thisBudgetMonth(now);
  const usages = await readBudgetUsages(user.userId, [budget], month, preferredCurrency, now);
  const taken = new Set(budgets.filter((other) => other.id !== budget.id).map((other) => other.category.id));
  const options = categories
    .filter((category) => category.type === "expense" && !taken.has(category.id))
    .map(({ id: categoryId, name }) => ({ id: categoryId, name }));
  return (
    <>
      <PageHeader title={budget.category.name} parent={PARENT} />
      <BudgetDetailsView
        budget={budget}
        usage={usages.items[0]?.usage ?? { kind: "unavailable" }}
        alertAt={
          isSupportedCurrency(budget.currency) ? alertAmount(budget.limit, budget.alertPercent, budget.currency) : null
        }
        monthLabel={month.label}
        note={leftOutText(usages.leftOut)}
        transactionsHref={historyHref({
          ...EMPTY_FILTERS,
          type: "expense",
          categoryId: budget.category.id,
          from: month.from,
          to: month.to,
        })}
        categories={options}
        currency={preferredCurrency}
      />
    </>
  );
}

export function BudgetDetails({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailSkeleton parent={PARENT} buttons={3} />}>
      {params.then(({ id }) => (
        <BudgetDetailsContent id={id} />
      ))}
    </Suspense>
  );
}
