"use client";

import { LoaderCircle } from "lucide-react";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useWatch } from "react-hook-form";

import { createTransaction, updateTransaction } from "@/app/(app)/transactions/actions";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass } from "@/components/auth/styles";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { MoneyFields } from "@/components/money/money-fields";
import { ScheduleFields } from "@/components/recurring/schedule-fields";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import { Input } from "@/components/ui/input";
import type { CategoryView } from "@/lib/categories/starter";
import type { AccountView } from "@/lib/db/accounts";
import type { CurrencyCode } from "@/lib/money/currencies";
import { todayInAppZone } from "@/lib/recurring/today";
import { cn } from "@/lib/utils";
import { DEFAULT_REPEAT, newTransactionSchema, type NewTransactionInput } from "@/lib/validation/recurring";
import {
  DESCRIPTION_MAX_LENGTH,
  EARLIEST_TRANSACTION_DATE,
  isCalendarDate,
  latestTransactionDate,
  todayIsoDate,
} from "@/lib/validation/transaction";

import { AccountField } from "./account-field";
import { CategoryField } from "./category-field";
import { type AccountOption, byAccountName, type TransactionFormHandle, withAccount } from "./entry-draft";
import { TagField } from "./tag-field";
import { TypeControl } from "./type-control";

// The transaction form (unit 2.2), in a dialog since the owner's UI changes: Edit on a transaction's page
// (2026-11-29) and Add transaction on the list (2026-11-30): Type, Account (unit 2.4), Amount (in the
// account's currency), Date, Category, Description and Tags (unit 2.3), checked on submit and then as the
// user types. There is no Currency select (unit 2.4, Question B3): choosing an account sets the
// transaction's currency. On success it hands over to `onSaved` (the page closes the dialog and
// refreshes); Cancel is `onCancel`. An account added with New account goes to `onAccountCreated`, so the
// page can refresh its own list (the form keeps its values: they are only read when it mounts). See
// context/feature-specs/phase-2/2.2-transaction-create-edit-delete.md, 2.3-categories-and-tags.md and
// 2.4-accounts.md, Pages and UI. In the Add dialog (unit 2.5) the dialog's three tabs replace the Type
// control (`showType` false) and use `ref` to carry the shared draft to and from the transfer form.

export interface TransactionFormLists {
  // The user's categories (both types; the field shows the chosen type's) and earlier tag names.
  categories: readonly CategoryView[];
  tagSuggestions: readonly string[];
  // The accounts to offer (unit 2.4): active ones, plus an edited transaction's archived or deleted one.
  accounts: readonly AccountOption[];
  // A new account made from the form starts in it.
  preferredCurrency: CurrencyCode;
}

// For the dialogs that hold this form (`onEscapeKeyDown`): Escape in a field whose list is open, such as
// the Tags suggestions, closes only that list. Radix listens for Escape on the document before the field
// does, so without this it closed the whole dialog and lost the draft (found by the browser test).
export function keepDialogOpenForOpenList(event: KeyboardEvent): void {
  const target = event.target;
  if (target instanceof HTMLElement && target.getAttribute("aria-expanded") === "true") {
    event.preventDefault();
  }
}

interface DialogHandlers {
  // Gets the saved entry's ID. The Add dialog uploads its receipts here (unit 2.7): the form stays busy
  // until it settles, and `busyLabel` says what is under way ("Uploading 1 of 2…"). Unit 4.1b: `repeats`
  // says how often it repeats when Repeat made it the first of a recurring rule.
  onSaved: (id: string, repeats?: string) => void | Promise<void>;
  onCancel: () => void;
  onAccountCreated?: (account: AccountView) => void;
}

export type TransactionFormProps = (
  | ({
      mode: "new";
      initial: NewTransactionInput;
      // False in the Add dialog, whose tabs set the type through `ref`.
      showType?: boolean;
    } & DialogHandlers &
      TransactionFormLists)
  | ({ mode: "edit"; id: string; initial: NewTransactionInput } & DialogHandlers & TransactionFormLists)
) & {
  // The Add dialog's handle (new transactions only).
  ref?: Ref<TransactionFormHandle>;
  // The Add dialog's Receipts field (unit 2.7), shown last, before the buttons.
  extraFields?: ReactNode;
  busyLabel?: string | null;
};

const buttonWidth = "w-full sm:w-auto";

// The date is read again on every render; nothing needs to announce a change.
function subscribeNever(): () => void {
  return () => {};
}

function serverToday(): string | null {
  return null;
}

export function TransactionForm({ ref, extraFields, busyLabel, ...props }: TransactionFormProps) {
  const isNew = props.mode === "new";
  // The Edit dialog's fields get their own IDs: the Add dialog's form may be in the document too (on a
  // page Cache Components keep mounted, hidden), and a label finds the first matching ID.
  const idPrefix = isNew ? "transaction" : "edit-transaction";
  // Unit 4.1b: the Add form's schema (with Repeat) for both; Edit never offers Repeat, so its `repeat`
  // stays null, and updateTransaction's schema drops it.
  const { form, formError, pending, onSubmit } = useAuthForm(
    newTransactionSchema,
    async (input) => {
      const result = props.mode === "new" ? await createTransaction(input) : await updateTransaction(props.id, input);
      if ("error" in result) {
        return result;
      }
      await props.onSaved(result.data.id, result.data.repeats);
      return undefined;
    },
    { repeat: null, ...props.initial },
  );
  const { errors, isSubmitted, isDirty } = form.formState;
  // An edit with nothing changed has nothing to save (owner's hand check, 2026-11-27): Save changes stays
  // off until a field differs from the saved values, and turns off again if they're changed back.
  const unchanged = !isNew && !isDirty;
  const { getValues, setValue } = form;
  const type = useWatch({ control: form.control, name: "type" }) ?? "expense";
  // The schema accepts any list (and checks it); the field only ever holds strings.
  const tags = (useWatch({ control: form.control, name: "tags" }) ?? []).filter(
    (tag): tag is string => typeof tag === "string",
  );

  // The form's own list, so an account added from the New account dialog joins it without a server
  // refresh (which would reset the form, Server Actions).
  const [accounts, setAccounts] = useState<readonly AccountOption[]>(props.accounts);
  const accountId = useWatch({ control: form.control, name: "accountId" }) ?? "";
  const account = accounts.find((item) => item.id === accountId) ?? null;

  // A transaction is in its account's currency (Question B3). The amount's error depends on it ("12.50" in
  // JPY), so it is checked again once the form has been submitted.
  function applyAccount(next: AccountOption | null) {
    if (next) {
      setValue("currency", next.currency as CurrencyCode, { shouldDirty: true });
    }
    if (isSubmitted) {
      void form.trigger("amount");
    }
  }

  // "Today" is the browser's own day (Question B): null while rendering on the server, so the server's
  // UTC clock never decides it, and the browser's date once hydrated. A new transaction's date starts
  // at it; the latest allowed date follows it. The field keeps its size meanwhile.
  const today = useSyncExternalStore(subscribeNever, todayIsoDate, serverToday);
  const latestDate = today ? latestTransactionDate(today) : undefined;
  useEffect(() => {
    if (isNew && today && !getValues("occurredOn")) {
      setValue("occurredOn", today);
    }
  }, [isNew, today, getValues, setValue]);

  // Unit 4.1b (Question G): Repeat, in the Add dialog's Expense and Income tabs. Ticked, `repeat` holds the
  // schedule fields; unticked, it is null, and the fields typed so far wait in `lastRepeat` for the next
  // tick. The entry's Date is the rule's start; the preview counts this entry as the first.
  const repeat = useWatch({ control: form.control, name: "repeat" });
  const repeating = repeat !== null && repeat !== undefined;
  const lastRepeat = useRef<NonNullable<NewTransactionInput["repeat"]>>({ ...DEFAULT_REPEAT });
  const occurredOn = useWatch({ control: form.control, name: "occurredOn" }) ?? "";
  const appToday = useMemo(() => todayInAppZone(), []);

  function toggleRepeat(next: boolean) {
    const options = { shouldDirty: true, shouldValidate: isSubmitted };
    if (next) {
      setValue("repeat", { ...lastRepeat.current }, options);
    } else {
      const current = getValues("repeat");
      if (current) {
        lastRepeat.current = current;
      }
      setValue("repeat", null, options);
    }
    // The Date's "today or later" applies only with Repeat.
    if (isSubmitted) {
      void form.trigger("occurredOn");
    }
  }

  // The Add dialog's tabs (unit 2.5): read and write the shared draft, set the type, share new accounts.
  useImperativeHandle(
    ref,
    (): TransactionFormHandle => ({
      getDraft: () => ({
        accountId: getValues("accountId") ?? "",
        amount: getValues("amount") ?? "",
        occurredOn: getValues("occurredOn") ?? "",
      }),
      setDraft: (draft) => {
        const next = accounts.find((item) => item.id === draft.accountId) ?? null;
        const options = { shouldDirty: true, shouldValidate: isSubmitted };
        setValue("accountId", next ? next.id : "", options);
        if (next) {
          setValue("currency", next.currency as CurrencyCode, options);
        }
        setValue("amount", draft.amount, options);
        if (draft.occurredOn) {
          setValue("occurredOn", draft.occurredOn, options);
        }
      },
      setType: (next) => {
        if (getValues("type") !== next) {
          setValue("type", next, { shouldDirty: true });
          setValue("categoryId", "", { shouldValidate: isSubmitted });
        }
      },
      addAccount: (created) => setAccounts((list) => withAccount(list, created)),
    }),
    [accounts, getValues, setValue, isSubmitted],
  );

  const submitButton = (
    <button
      type="submit"
      disabled={pending || unchanged}
      aria-disabled={pending || unchanged}
      className={cn(settingsPrimaryButtonClass, buttonWidth)}
    >
      {pending ? (
        <>
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {busyLabel ?? "Saving…"}
        </>
      ) : isNew ? (
        "Add transaction"
      ) : (
        "Save changes"
      )}
    </button>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      {props.mode === "new" && props.showType === false ? null : (
        <TypeControl
          registration={form.register("type", {
            // The category list follows the type, so a change clears the choice (an expense can't keep an
            // income category).
            onChange: () => setValue("categoryId", "", { shouldValidate: isSubmitted }),
          })}
          error={errors.type?.message}
          idPrefix={idPrefix}
        />
      )}
      <AccountField
        accounts={accounts}
        value={accountId}
        registration={form.register("accountId", {
          onChange: (event: { target: { value: string } }) =>
            applyAccount(accounts.find((item) => item.id === event.target.value) ?? null),
        })}
        preferredCurrency={props.preferredCurrency}
        onCreated={(created) => {
          // The new option must be in the select before it is chosen, or the browser keeps showing
          // another one (found by the browser test): render the list first, then select it.
          flushSync(() => setAccounts((list) => [...list, created].sort(byAccountName)));
          props.onAccountCreated?.(created);
          setValue("accountId", created.id, { shouldDirty: true, shouldValidate: isSubmitted });
          applyAccount(created);
        }}
        error={errors.accountId?.message}
        idPrefix={idPrefix}
      />
      <MoneyFields form={form} idPrefix={idPrefix} currencySuffix={account?.currency ?? null} />
      <FormField id={`${idPrefix}-date`} label="Date" error={errors.occurredOn?.message}>
        {(control) => (
          <Input
            {...control}
            {...form.register("occurredOn")}
            type="date"
            min={EARLIEST_TRANSACTION_DATE}
            max={latestDate}
            className={cn(authInputClass, "w-full tabular-nums sm:w-56")}
          />
        )}
      </FormField>
      {isNew ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink sm:min-h-0">
              <input
                id={`${idPrefix}-repeat`}
                type="checkbox"
                checked={repeating}
                onChange={(event) => toggleRepeat(event.target.checked)}
                aria-describedby={`${idPrefix}-repeat-help`}
                className="size-4 shrink-0 cursor-pointer rounded-sm border border-line accent-action focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:outline-none"
              />
              Repeat
            </label>
            <p id={`${idPrefix}-repeat-help`} className="pl-7 text-xs text-ink-muted">
              Tags and receipts stay with this entry; later entries get the rest.
            </p>
          </div>
          {repeating ? (
            <ScheduleFields
              form={form}
              idPrefix={`${idPrefix}-repeat`}
              namePrefix="repeat."
              startsOn={occurredOn}
              progress={{ postedCount: 1, lastPostedOn: isCalendarDate(occurredOn) ? occurredOn : null }}
              today={appToday}
            />
          ) : null}
        </div>
      ) : null}
      <CategoryField
        categories={props.categories}
        type={type}
        registration={form.register("categoryId")}
        error={errors.categoryId?.message}
        idPrefix={idPrefix}
      />
      <FormField id={`${idPrefix}-description`} label="Description" error={errors.description?.message}>
        {(control) => (
          <Input
            {...control}
            {...form.register("description")}
            type="text"
            autoComplete="off"
            maxLength={DESCRIPTION_MAX_LENGTH}
            placeholder="What was it for?"
            className={authInputClass}
          />
        )}
      </FormField>
      <TagField
        value={tags}
        onChange={(next) => setValue("tags", next, { shouldDirty: true, shouldValidate: isSubmitted })}
        suggestions={props.tagSuggestions}
        error={errors.tags?.message ?? errors.tags?.root?.message}
        idPrefix={idPrefix}
      />
      {extraFields}
      {/* As the app's other dialogs: Cancel, then the primary button on the right; primary on top on phones. */}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={pending}
          onClick={props.onCancel}
          className={cn(settingsOutlineButtonClass, buttonWidth)}
        >
          Cancel
        </button>
        {submitButton}
      </div>
    </form>
  );
}
