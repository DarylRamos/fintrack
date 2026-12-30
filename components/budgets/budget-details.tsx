import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import { requireUser } from "@/lib/auth/session";
import { readBudgetUsages } from "@/lib/budgets/read";
import { alertAmount, budgetMonthOf } from "@/lib/budgets/usage";
import { getBudget } from "@/lib/db/budgets";
import { getProfile } from "@/lib/db/profiles";
import { historyHref } from "@/lib/history/params";
import { isSupportedCurrency } from "@/lib/money/currencies";
import { todayInAppZone } from "@/lib/recurring/today";
import { budgetIdSchema } from "@/lib/validation/budget";
import { EMPTY_FILTERS } from "@/lib/validation/history";

import { BudgetDetailsView } from "./budget-details-view";
import { leftOutText } from "./budget-text";

// A budget's own page, header included (unit 6.1): its category is the title, so the whole page is read at
// request time behind Suspense, with the breadcrumb up to Budgets in the skeleton. The budget first, then
// this month's usage for its category alone. A budget that has ended (unit 6.5) shows its last month instead, and can't
// be changed, so an old alert's link still opens something. A malformed, missing or other user's ID is a 404.

const PARENT = { title: "Budgets", href: "/budgets" };

async function BudgetDetailsContent({ id }: { id: string }) {
  const user = await requireUser();
  const parsedId = budgetIdSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }
  const now = new Date();
  const today = todayInAppZone(now);
  const [found, { preferredCurrency }] = await Promise.all([
    getBudget(user.userId, parsedId.data, today.slice(0, 7)),
    getProfile(user.userId),
  ]);
  if (!found) {
    notFound();
  }
  const { budget, ended } = found;
  const month = budgetMonthOf(ended ?? today.slice(0, 7), today);
  const usages = await readBudgetUsages(user.userId, [budget], month, preferredCurrency, now);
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
        ended={ended !== null}
        note={leftOutText(usages.leftOut)}
        transactionsHref={historyHref({
          ...EMPTY_FILTERS,
          type: "expense",
          categoryId: budget.category.id,
          from: month.from,
          to: month.to,
        })}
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
