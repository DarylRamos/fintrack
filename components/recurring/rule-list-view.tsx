"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { settingsPrimaryButtonClass } from "@/components/settings/styles";
import { StatusToast, useDoneParam, useStatusMessage } from "@/components/status/status-message";
import { keepDialogOpenForOpenList } from "@/components/transactions/transaction-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { RuleView } from "@/lib/db/recurring-rules";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";
import type { RuleInput } from "@/lib/validation/recurring";

import { RULE_DONE_MESSAGES, ruleAddedMessage } from "./recurring-text";
import { RuleForm, type RuleFormLists } from "./rule-form";
import { RuleRow } from "./rule-row";

// The Recurring page's content (unit 4.1a): a toolbar with Add recurring transaction (status messages pop up
// in the lower right), then one card of rules (active by next date, then paused, then ended), or the empty
// state. Add opens the rule form in a dialog; after a save it closes, and "Recurring transaction added."
// pops up with the refreshed list (one transition). Deleting on a rule's page redirects here with `?done=`.
// The phone's back gesture closes the dialog. See context/feature-specs/phase-4/4.1a-recurring-rules.md.

const addButtonClass = cn(settingsPrimaryButtonClass, "w-full sm:w-auto");

// A new rule: an expense, at the only active account when there is exactly one, repeating every month
// with no end. The start is set to today by the form.
function initialValues(lists: RuleFormLists): RuleInput {
  const only = lists.accounts.length === 1 ? lists.accounts[0] : null;
  return {
    type: "expense",
    amount: "",
    currency: only ? (only.currency as CurrencyCode) : lists.preferredCurrency,
    accountId: only?.id ?? "",
    categoryId: "",
    description: "",
    startsOn: "",
    unit: "month",
    count: 1,
    endsKind: "never",
    endsOn: "",
    endsAfter: "",
  };
}

export function RuleListView({ rules, lists }: { rules: readonly RuleView[]; lists: RuleFormLists }) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  useDoneParam(RULE_DONE_MESSAGES, show);
  const [adding, setAdding] = useState(false);
  const [, startTransition] = useTransition();
  useCloseOnBack(adding, () => setAdding(false));

  function openAdd() {
    show(null);
    setAdding(true);
  }

  const addButton = (
    <button type="button" onClick={openAdd} className={addButtonClass}>
      <Plus className="size-4" aria-hidden="true" />
      Add recurring transaction
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
      {rules.length === 0 ? (
        <section className="flex flex-col items-start gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
          <p className="text-sm text-ink">No recurring transactions yet.</p>
          {addButton}
        </section>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end">{addButton}</div>
          <section aria-labelledby="recurring-rules-heading" className="overflow-hidden rounded-lg border border-line bg-surface">
            <h2 id="recurring-rules-heading" className="sr-only">
              Your recurring transactions
            </h2>
            <ul className="divide-y divide-line">
              {rules.map((rule) => (
                <RuleRow key={rule.id} rule={rule} />
              ))}
            </ul>
          </section>
        </>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent
          onEscapeKeyDown={keepDialogOpenForOpenList}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-xl md:p-6"
        >
          <DialogHeader className="pr-8">
            <DialogTitle>Add recurring transaction</DialogTitle>
            <DialogDescription className="sr-only">An income or expense that repeats on a schedule.</DialogDescription>
          </DialogHeader>
          <RuleForm
            mode="new"
            {...lists}
            initial={initialValues(lists)}
            onSaved={(_id, postedToday) => {
              setAdding(false);
              startTransition(() => {
                show(ruleAddedMessage(postedToday));
                router.refresh();
              });
            }}
            onCancel={() => setAdding(false)}
            onAccountCreated={() => startTransition(() => router.refresh())}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
