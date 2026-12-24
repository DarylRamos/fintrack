"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { settingsPrimaryButtonClass } from "@/components/settings/styles";
import { StatusToast, useDoneParam, useStatusMessage } from "@/components/status/status-message";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BudgetUsageItem } from "@/lib/budgets/build";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";
import { DEFAULT_ALERT_PERCENT } from "@/lib/validation/budget";

import { BudgetForm, type BudgetCategoryOption } from "./budget-form";
import { BudgetRow } from "./budget-row";
import { ALL_BUDGETED, BUDGET_ADDED, BUDGET_DONE_MESSAGES, EMPTY_BUDGETS } from "./budget-text";

// The Budgets page's content (unit 6.1): a toolbar with this month ("December 2026 · 7 days left") and Add
// budget (status messages pop up in the lower right), then one card of budgets, highest share first, and any
// left-out note; or the empty state. Add opens the budget form in a dialog; after a save it closes, and "Budget
// added." pops up with the refreshed list (one transition). Deleting on a budget's page redirects here with
// `?done=`. The phone's back gesture closes the dialog. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.

const addButtonClass = cn(settingsPrimaryButtonClass, "w-full sm:w-auto");

export function BudgetListView({
  items,
  monthText,
  note,
  freeCategories,
  currency,
}: {
  items: readonly BudgetUsageItem[];
  monthText: string;
  note: string | null;
  freeCategories: readonly BudgetCategoryOption[];
  currency: CurrencyCode;
}) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  useDoneParam(BUDGET_DONE_MESSAGES, show);
  const [adding, setAdding] = useState(false);
  const [, startTransition] = useTransition();
  useCloseOnBack(adding, () => setAdding(false));
  const allBudgeted = freeCategories.length === 0;

  const addButton = (
    <button
      type="button"
      disabled={allBudgeted}
      aria-describedby={allBudgeted ? "budgets-all-budgeted" : undefined}
      onClick={() => {
        show(null);
        setAdding(true);
      }}
      className={addButtonClass}
    >
      <Plus className="size-4" aria-hidden="true" />
      Add budget
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
      {items.length === 0 ? (
        <section className="flex flex-col items-start gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
          <p className="text-sm text-ink">{EMPTY_BUDGETS}</p>
          {addButton}
        </section>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-ink-muted">{monthText}</p>
            <div className="flex flex-col gap-1 sm:items-end">
              {addButton}
              {allBudgeted ? (
                <p id="budgets-all-budgeted" className="text-xs text-ink-muted">
                  {ALL_BUDGETED}
                </p>
              ) : null}
            </div>
          </div>
          <section aria-labelledby="budgets-heading" className="overflow-hidden rounded-lg border border-line bg-surface">
            <h2 id="budgets-heading" className="sr-only">
              Your budgets this month
            </h2>
            <ul className="divide-y divide-line">
              {items.map((item) => (
                <BudgetRow key={item.budget.id} item={item} />
              ))}
            </ul>
          </section>
          {note ? <p className="text-xs text-ink-muted">{note}</p> : null}
        </>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-md md:p-6">
          <DialogHeader className="pr-8">
            <DialogTitle>Add budget</DialogTitle>
            <DialogDescription className="sr-only">A monthly spending limit for one category.</DialogDescription>
          </DialogHeader>
          <BudgetForm
            mode="new"
            categories={freeCategories}
            currency={currency}
            initial={{
              categoryId: freeCategories.length === 1 ? freeCategories[0].id : "",
              amount: "",
              currency,
              alertPercent: String(DEFAULT_ALERT_PERCENT),
            }}
            onSaved={() => {
              setAdding(false);
              startTransition(() => {
                show(BUDGET_ADDED);
                router.refresh();
              });
            }}
            onCancel={() => setAdding(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
