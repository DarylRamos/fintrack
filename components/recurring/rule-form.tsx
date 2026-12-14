"use client";

import { LoaderCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { useWatch } from "react-hook-form";

import { createRecurringRule, updateRecurringRule } from "@/app/(app)/transactions/recurring/actions";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass } from "@/components/auth/styles";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { MoneyFields } from "@/components/money/money-fields";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import { AccountField } from "@/components/transactions/account-field";
import { CategoryField } from "@/components/transactions/category-field";
import { type AccountOption, byAccountName } from "@/components/transactions/entry-draft";
import { TypeControl } from "@/components/transactions/type-control";
import { Input } from "@/components/ui/input";
import type { CategoryView } from "@/lib/categories/starter";
import type { AccountView } from "@/lib/db/accounts";
import type { CurrencyCode } from "@/lib/money/currencies";
import type { RuleProgress } from "@/lib/recurring/schedule";
import { todayInAppZone } from "@/lib/recurring/today";
import { cn } from "@/lib/utils";
import { makeRuleSchema, newRuleSchema, type RuleInput } from "@/lib/validation/recurring";
import { DESCRIPTION_MAX_LENGTH, latestTransactionDate } from "@/lib/validation/transaction";

import { ScheduleFields } from "./schedule-fields";

// A recurring rule's form (unit 4.1a), in the Add and Edit dialogs: Type, Account (with New account),
// Amount (in the account's currency), Description, Category, Starts on, then the schedule fields (Repeats,
// Ends and the preview). Checked on submit and then as the user types, as the transaction form. A new rule
// starts today in the app's time zone (Question D); an edit keeps an older rule's start, but a changed start
// can't be before today (Question E). On success it hands over to `onSaved` (the page closes the dialog and
// refreshes). See context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it shows.

export interface RuleFormLists {
  categories: readonly CategoryView[];
  // Active accounts, plus an edited rule's own archived one.
  accounts: readonly AccountOption[];
  // A new account made from the form starts in it.
  preferredCurrency: CurrencyCode;
}

type RuleFormProps = RuleFormLists & {
  // `postedToday`: the rule was due today, and today's entry was added with the save (unit 4.2).
  onSaved: (id: string, postedToday: boolean) => void;
  onCancel: () => void;
  onAccountCreated?: (account: AccountView) => void;
} & (
    | { mode: "new"; initial: RuleInput }
    | { mode: "edit"; id: string; initial: RuleInput; progress: Pick<RuleProgress, "postedCount" | "lastPostedOn"> }
  );

const buttonWidth = "w-full sm:w-auto";
const NO_PROGRESS = { postedCount: 0, lastPostedOn: null };

export function RuleForm(props: RuleFormProps) {
  const isNew = props.mode === "new";
  // The Edit dialog's fields get their own IDs (the list's Add form can be in the document, on a kept page).
  const idPrefix = isNew ? "recurring" : "edit-recurring";
  // The dialog renders only in the browser (once opened), so "today" is the browser's clock in the app's zone.
  const today = useMemo(() => todayInAppZone(), []);
  const savedStartsOn = props.mode === "edit" ? props.initial.startsOn : null;
  const schema = useMemo(
    () => (savedStartsOn === null ? newRuleSchema : makeRuleSchema({ saved: savedStartsOn })),
    [savedStartsOn],
  );
  const { form, formError, pending, onSubmit } = useAuthForm(
    schema,
    async (input) => {
      const result = props.mode === "new" ? await createRecurringRule(input) : await updateRecurringRule(props.id, input);
      if ("error" in result) {
        return result;
      }
      props.onSaved(result.data.id, result.data.postedToday);
      return undefined;
    },
    { ...props.initial, startsOn: props.initial.startsOn || today },
  );
  const { errors, isSubmitted, isDirty } = form.formState;
  const unchanged = !isNew && !isDirty;
  const { setValue } = form;
  const type = useWatch({ control: form.control, name: "type" }) ?? "expense";
  const startsOn = useWatch({ control: form.control, name: "startsOn" }) ?? "";

  const [accounts, setAccounts] = useState<readonly AccountOption[]>(props.accounts);
  const accountId = useWatch({ control: form.control, name: "accountId" }) ?? "";
  const account = accounts.find((item) => item.id === accountId) ?? null;

  // A rule is in its account's currency, as a transaction is.
  function applyAccount(next: AccountOption | null) {
    if (next) {
      setValue("currency", next.currency as CurrencyCode, { shouldDirty: true });
    }
    if (isSubmitted) {
      void form.trigger("amount");
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      <TypeControl
        registration={form.register("type", {
          onChange: () => setValue("categoryId", "", { shouldValidate: isSubmitted }),
        })}
        error={errors.type?.message}
        idPrefix={idPrefix}
      />
      <AccountField
        accounts={accounts}
        value={accountId}
        registration={form.register("accountId", {
          onChange: (event: { target: { value: string } }) =>
            applyAccount(accounts.find((item) => item.id === event.target.value) ?? null),
        })}
        preferredCurrency={props.preferredCurrency}
        onCreated={(created) => {
          flushSync(() => setAccounts((list) => [...list, created].sort(byAccountName)));
          props.onAccountCreated?.(created);
          setValue("accountId", created.id, { shouldDirty: true, shouldValidate: isSubmitted });
          applyAccount(created);
        }}
        error={errors.accountId?.message}
        idPrefix={idPrefix}
      />
      <MoneyFields form={form} idPrefix={idPrefix} currencySuffix={account?.currency ?? null} />
      <FormField id={`${idPrefix}-description`} label="Description" error={errors.description?.message}>
        {(control) => (
          <Input
            {...control}
            {...form.register("description")}
            type="text"
            autoComplete="off"
            maxLength={DESCRIPTION_MAX_LENGTH}
            placeholder="Such as Rent or Salary"
            className={authInputClass}
          />
        )}
      </FormField>
      <CategoryField
        categories={props.categories}
        type={type}
        registration={form.register("categoryId")}
        error={errors.categoryId?.message}
        idPrefix={idPrefix}
      />
      <FormField id={`${idPrefix}-starts-on`} label="Starts on" error={errors.startsOn?.message}>
        {(control) => (
          <Input
            {...control}
            {...form.register("startsOn")}
            type="date"
            min={savedStartsOn !== null && savedStartsOn < today ? savedStartsOn : today}
            max={latestTransactionDate(today)}
            className={cn(authInputClass, "w-full tabular-nums sm:w-56")}
          />
        )}
      </FormField>
      <ScheduleFields
        form={form}
        idPrefix={idPrefix}
        startsOn={startsOn}
        progress={props.mode === "edit" ? props.progress : NO_PROGRESS}
        today={today}
      />
      <p className="text-xs text-ink-muted">Each entry is added on its date.</p>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={pending}
          onClick={props.onCancel}
          className={cn(settingsOutlineButtonClass, buttonWidth)}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={pending || unchanged}
          aria-disabled={pending || unchanged}
          className={cn(settingsPrimaryButtonClass, buttonWidth)}
        >
          {pending ? (
            <>
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Saving…
            </>
          ) : isNew ? (
            "Add recurring transaction"
          ) : (
            "Save changes"
          )}
        </button>
      </div>
    </form>
  );
}
