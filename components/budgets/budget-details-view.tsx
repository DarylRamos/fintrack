"use client";

import { ListFilter, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { DetailCard, DetailItem, DetailList } from "@/components/details/detail-parts";
import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { StatusToast, useStatusMessage } from "@/components/status/status-message";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { BudgetUsage } from "@/lib/budgets/usage";
import type { BudgetView } from "@/lib/db/budgets";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import { BudgetForm } from "./budget-form";
import { alertLevelText, CHANGES_SAVED, endedText, money, NOT_AVAILABLE, THIS_MONTH_ONLY } from "./budget-text";
import { DeleteBudget } from "./delete-budget";
import { UsageBar, UsageLine } from "./usage-bar";

// A budget's own page (unit 6.1): a toolbar with View transactions (the history filtered to the category and
// this month, expenses only), Edit and Delete (status messages pop up in the lower right), then one card: "This
// month" over the spent amount and "of SGD 400.00", the usage bar (a `meter`) and the left-or-over line with the
// state, then Monthly limit, Alert level, Category and Repeats (unit 6.5). Edit opens the budget form in a dialog. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.

const buttonWidth = "w-full sm:w-auto";

export function BudgetDetailsView({
  budget,
  usage,
  alertAt,
  monthLabel,
  ended,
  note,
  transactionsHref,
  currency,
}: {
  budget: BudgetView;
  usage: BudgetUsage;
  // The amount at the alert level, in the budget's currency (null for a code no longer in the list).
  alertAt: string | null;
  // This month, or the last month of a budget that has ended (unit 6.5).
  monthLabel: string;
  ended: boolean;
  note: string | null;
  transactionsHref: string;
  currency: CurrencyCode;
}) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  const [editing, setEditing] = useState(false);
  const [, startTransition] = useTransition();
  useCloseOnBack(editing, () => setEditing(false));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href={transactionsHref} className={cn(settingsOutlineButtonClass, buttonWidth)}>
            <ListFilter className="size-4" aria-hidden="true" />
            View transactions
          </Link>
          {ended ? null : (
            <>
              <button
                type="button"
                onClick={() => {
                  show(null);
                  setEditing(true);
                }}
                className={cn(settingsOutlineButtonClass, buttonWidth)}
              >
                <Pencil className="size-4" aria-hidden="true" />
                Edit
              </button>
              <DeleteBudget id={budget.id} name={budget.category.name} />
            </>
          )}
        </div>
      </div>
      <DetailCard>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <p className="text-xs text-ink-muted">{ended ? endedText(monthLabel) : `This month · ${monthLabel}`}</p>
            {usage.kind === "amount" ? (
              <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
                <span className="text-2xl font-semibold text-ink">{money(usage.spent, budget.currency)}</span>
                <span className="text-sm text-ink-muted">of {money(usage.limit, budget.currency)}</span>
              </p>
            ) : (
              <p className="text-sm text-ink-muted">{NOT_AVAILABLE}</p>
            )}
          </div>
          {usage.kind === "amount" ? (
            <>
              <UsageBar usage={usage} currency={budget.currency} label={ended ? `Spent in ${monthLabel}` : undefined} />
              <UsageLine usage={usage} currency={budget.currency} className="text-sm" />
            </>
          ) : null}
        </div>
        <DetailList>
          <DetailItem label="Monthly limit">
            <span className="tabular-nums">{money(budget.limit, budget.currency)}</span>
          </DetailItem>
          <DetailItem label="Alert level">
            <span className="tabular-nums">
              {alertAt === null ? `${budget.alertPercent}%` : alertLevelText(budget.alertPercent, alertAt, budget.currency)}
            </span>
          </DetailItem>
          <DetailItem label="Category">{budget.category.name}</DetailItem>
          {ended ? null : (
            <DetailItem label="Repeats">{budget.repeats ? "Every month" : THIS_MONTH_ONLY}</DetailItem>
          )}
        </DetailList>
      </DetailCard>
      {note ? <p className="text-xs text-ink-muted">{note}</p> : null}
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-md md:p-6">
          <DialogHeader className="pr-8">
            <DialogTitle>Edit budget</DialogTitle>
            <DialogDescription className="sr-only">Change this budget&apos;s limit, alert level or whether it repeats, from this month on.</DialogDescription>
          </DialogHeader>
          <BudgetForm
            mode="edit"
            id={budget.id}
            categoryName={budget.category.name}
            monthLabel={monthLabel}
            currency={currency}
            initial={{
              categoryId: budget.category.id,
              amount: budget.limit,
              currency,
              alertPercent: String(budget.alertPercent),
              repeats: budget.repeats,
            }}
            onSaved={() => {
              setEditing(false);
              startTransition(() => {
                show(CHANGES_SAVED);
                router.refresh();
              });
            }}
            onCancel={() => setEditing(false)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
