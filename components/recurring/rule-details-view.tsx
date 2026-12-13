"use client";

import { LoaderCircle, Pause, Pencil, Play } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { pauseRecurringRule, resumeRecurringRule } from "@/app/(app)/transactions/recurring/actions";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { FormAlert } from "@/components/auth/form-alert";
import { DetailCard, DetailItem, DetailList } from "@/components/details/detail-parts";
import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { StatusToast, useStatusMessage } from "@/components/status/status-message";
import { TYPE_LABELS } from "@/components/transactions/amount-text";
import type { AccountOption } from "@/components/transactions/entry-draft";
import { keepDialogOpenForOpenList } from "@/components/transactions/transaction-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CategoryView } from "@/lib/categories/starter";
import { formatCalendarDate } from "@/lib/dates";
import type { RuleView } from "@/lib/db/recurring-rules";
import type { CurrencyCode } from "@/lib/money/currencies";
import { describeSchedule } from "@/lib/recurring/schedule";
import { cn } from "@/lib/utils";

import { DeleteRule } from "./delete-rule";
import { endsText, nextDates, ruleAmount, STATUS_TAG } from "./recurring-text";
import { RuleForm } from "./rule-form";

// A recurring rule's own page (unit 4.1a): a toolbar with Edit, Pause or Resume, and Delete (status messages
// pop up in the lower right), then one card with the signed amount (and a "Paused" or "Ended" tag) and the
// details, then "Next dates". Edit opens the rule form in a dialog; Pause and Resume act at once and the
// page refreshes. Resuming works out the next date from today, skipping the dates missed while paused;
// it is refused while the rule's account is archived. See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it shows.

const linkClass =
  "rounded-sm font-medium text-ink underline underline-offset-4 hover:text-ink-muted focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none";

const buttonWidth = "w-full sm:w-auto";

export function RuleDetailsView({
  rule,
  categories,
  accounts,
  preferredCurrency,
}: {
  rule: RuleView;
  categories: readonly CategoryView[];
  accounts: readonly AccountOption[];
  preferredCurrency: CurrencyCode;
}) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toggling, startToggle] = useTransition();
  const [, startTransition] = useTransition();
  useCloseOnBack(editing, () => setEditing(false));
  const dates = nextDates(rule);

  function onSaved() {
    setEditing(false);
    startTransition(() => {
      show("Changes saved.");
      router.refresh();
    });
  }

  function togglePause() {
    show(null);
    setError(null);
    startToggle(async () => {
      if (rule.paused) {
        const result = await resumeRecurringRule(rule.id);
        if ("error" in result) {
          setError(result.error.message);
          return;
        }
        const next = result.data.nextDueOn;
        show(next === null ? "Resumed. It has no more dates." : `Resumed. Next on ${formatCalendarDate(next)}.`);
      } else {
        const result = await pauseRecurringRule(rule.id);
        if ("error" in result) {
          setError(result.error.message);
          return;
        }
        show("Paused.");
      }
      router.refresh();
    });
  }

  const canToggle = rule.status !== "ended";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            disabled={toggling}
            onClick={() => {
              show(null);
              setError(null);
              setEditing(true);
            }}
            className={cn(settingsOutlineButtonClass, buttonWidth)}
          >
            <Pencil className="size-4" aria-hidden="true" />
            Edit
          </button>
          {canToggle ? (
            <button
              type="button"
              disabled={toggling}
              aria-disabled={toggling}
              onClick={togglePause}
              className={cn(settingsOutlineButtonClass, buttonWidth)}
            >
              {toggling ? (
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : rule.paused ? (
                <Play className="size-4" aria-hidden="true" />
              ) : (
                <Pause className="size-4" aria-hidden="true" />
              )}
              {rule.paused ? "Resume" : "Pause"}
            </button>
          ) : null}
          <DeleteRule id={rule.id} disabled={toggling} />
        </div>
      </div>
      <FormAlert message={error} />
      <DetailCard>
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-2 text-xs text-ink-muted">
            Amount
            {rule.status === "active" ? null : (
              <span className="rounded-md bg-fill px-1.5 py-0.5 text-xs font-medium text-ink-muted">
                {STATUS_TAG[rule.status]}
              </span>
            )}
          </p>
          <p className="text-2xl font-semibold text-ink tabular-nums">{ruleAmount(rule)}</p>
        </div>
        <DetailList>
          <DetailItem label="Type">{TYPE_LABELS[rule.type]}</DetailItem>
          <DetailItem label="Repeats">{describeSchedule(rule)}</DetailItem>
          <DetailItem label="Starts">{formatCalendarDate(rule.startsOn)}</DetailItem>
          <DetailItem label="Ends">{endsText(rule)}</DetailItem>
          <DetailItem label="Next date">
            {rule.status === "paused" ? (
              <span className="text-ink-muted">None while paused</span>
            ) : rule.nextDueOn === null ? (
              <span className="text-ink-muted">Ended</span>
            ) : (
              formatCalendarDate(rule.nextDueOn)
            )}
          </DetailItem>
          <DetailItem label="Account">
            <Link href={`/accounts/${rule.account.id}`} className={linkClass}>
              {rule.account.name}
            </Link>
            {rule.account.archived ? <span className="text-ink-muted"> (archived)</span> : null}
          </DetailItem>
          <DetailItem label="Category">{rule.category?.name ?? <span className="text-ink-muted">None</span>}</DetailItem>
        </DetailList>
      </DetailCard>
      {dates.length > 0 ? (
        <section aria-labelledby="next-dates-heading" className="flex flex-col gap-2">
          <h2 id="next-dates-heading" className="text-base font-semibold text-ink">
            Next dates
          </h2>
          <ul className="flex flex-col gap-1 text-sm text-ink tabular-nums">
            {dates.map((date) => (
              <li key={date}>{formatCalendarDate(date)}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent
          onEscapeKeyDown={keepDialogOpenForOpenList}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-xl md:p-6"
        >
          <DialogHeader className="pr-8">
            <DialogTitle>Edit recurring transaction</DialogTitle>
            <DialogDescription className="sr-only">Change this recurring transaction. Entries already added stay as they are.</DialogDescription>
          </DialogHeader>
          <RuleForm
            mode="edit"
            id={rule.id}
            categories={categories}
            accounts={accounts}
            preferredCurrency={preferredCurrency}
            progress={{ postedCount: rule.postedCount, lastPostedOn: rule.lastPostedOn }}
            initial={{
              type: rule.type,
              amount: rule.amount,
              currency: rule.currency as CurrencyCode,
              accountId: rule.account.id,
              categoryId: rule.category?.id ?? "",
              description: rule.description,
              startsOn: rule.startsOn,
              unit: rule.unit,
              count: rule.count,
              endsKind: rule.endsOn !== null ? "on" : rule.occurrenceLimit !== null ? "after" : "never",
              endsOn: rule.endsOn ?? "",
              endsAfter: rule.occurrenceLimit ?? "",
            }}
            onSaved={onSaved}
            onCancel={() => setEditing(false)}
            onAccountCreated={() => startTransition(() => router.refresh())}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
