"use client";

import { LoaderCircle } from "lucide-react";
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { type UseFormRegisterReturn, useWatch } from "react-hook-form";

import { createTransfer, updateTransfer } from "@/app/(app)/transactions/transfers/actions";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass } from "@/components/auth/styles";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import { AccountField } from "@/components/transactions/account-field";
import {
  type AccountOption,
  byAccountName,
  type EntryFormHandle,
  withAccount,
} from "@/components/transactions/entry-draft";
import { Input } from "@/components/ui/input";
import { type CurrencyCode, isSupportedCurrency } from "@/lib/money/currencies";
import { amountPlaceholder } from "@/lib/money/format";
import { cn } from "@/lib/utils";
import {
  EARLIEST_TRANSACTION_DATE,
  latestTransactionDate,
  todayIsoDate,
} from "@/lib/validation/transaction";
import { TRANSFER_NOTE_MAX_LENGTH, type TransferInput, transferSchema } from "@/lib/validation/transfer";

// The transfer form (unit 2.5): From and To (each with New account), Amount (in From's currency),
// Amount received (only when To's currency differs), Fee (optional, saved as an expense on From), Date
// and Note (optional). Choosing an account sets that side's currency; To never offers the account
// chosen in From. Checked on submit and then as the user types. On success it hands over to `onSaved`
// (the page closes the dialog and refreshes); Cancel is `onCancel`. In the Add transaction dialog it is
// the Transfer tab, and `ref` carries the shared draft (From, Amount, Date) to and from the transaction
// form. See context/feature-specs/phase-2/2.5-transfers.md, Pages and UI.

export interface TransferFormLists {
  // The accounts to offer: active ones, plus an edited transfer's archived or deleted ones.
  accounts: readonly AccountOption[];
  // A new account made from the form starts in it.
  preferredCurrency: CurrencyCode;
}

interface DialogHandlers {
  // Gets the saved entry's ID. The Add dialog uploads its receipts here (unit 2.7): the form stays busy
  // until it settles, and `busyLabel` says what is under way ("Uploading 1 of 2…").
  onSaved: (id: string) => void | Promise<void>;
  onCancel: () => void;
  onAccountCreated?: (account: AccountOption) => void;
}

export type TransferFormProps = (
  | ({ mode: "new"; initial: TransferInput } & DialogHandlers & TransferFormLists)
  | ({ mode: "edit"; id: string; initial: TransferInput } & DialogHandlers & TransferFormLists)
) & {
  // The Add dialog's handle (new transfers only).
  ref?: Ref<EntryFormHandle>;
  // The Add dialog's Receipts field (unit 2.7), shown last, before the buttons.
  extraFields?: ReactNode;
  busyLabel?: string | null;
};

const buttonWidth = "w-full sm:w-auto";

function subscribeNever(): () => void {
  return () => {};
}

function serverToday(): string | null {
  return null;
}

// An amount field with its currency shown inside the right edge, as the transaction form's Amount.
function AmountField({
  id,
  label,
  registration,
  currency,
  error,
  description,
}: {
  id: string;
  label: string;
  registration: UseFormRegisterReturn;
  currency: string | null;
  error?: string;
  description?: string;
}) {
  return (
    <FormField id={id} label={label} error={error} description={description}>
      {(control) => (
        <div className="relative w-full sm:w-72">
          <Input
            {...control}
            {...registration}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={currency && isSupportedCurrency(currency) ? amountPlaceholder(currency) : "0.00"}
            className={cn(authInputClass, "tabular-nums", currency && "pr-14")}
          />
          {currency ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-ink-muted"
            >
              {currency}
            </span>
          ) : null}
        </div>
      )}
    </FormField>
  );
}

export function TransferForm({ ref, extraFields, busyLabel, ...props }: TransferFormProps) {
  const isNew = props.mode === "new";
  // Kept apart from the transaction form's IDs, and the Edit dialog's from the Add dialog's.
  const idPrefix = isNew ? "transfer" : "edit-transfer";
  const { form, formError, pending, onSubmit } = useAuthForm(
    transferSchema,
    async (input) => {
      const result = props.mode === "new" ? await createTransfer(input) : await updateTransfer(props.id, input);
      if ("error" in result) {
        return result;
      }
      await props.onSaved(result.data.id);
      return undefined;
    },
    props.initial,
  );
  const { errors, isSubmitted, isDirty } = form.formState;
  const unchanged = !isNew && !isDirty;
  const { getValues, setValue } = form;

  // The form's own list, so an account added with New account joins it without a server refresh.
  const [accounts, setAccounts] = useState<readonly AccountOption[]>(props.accounts);
  const fromAccountId = useWatch({ control: form.control, name: "fromAccountId" }) ?? "";
  const toAccountId = useWatch({ control: form.control, name: "toAccountId" }) ?? "";
  const from = accounts.find((item) => item.id === fromAccountId) ?? null;
  const to = accounts.find((item) => item.id === toAccountId) ?? null;
  const toOptions = accounts.filter((item) => item.id !== fromAccountId);
  const crossCurrency = from !== null && to !== null && from.currency !== to.currency;

  // Each side is in its account's currency. The amounts' errors depend on them, so they are checked
  // again once the form has been submitted.
  function recheck() {
    if (isSubmitted) {
      void form.trigger(["amount", "toAmount", "fee", "toAccountId"]);
    }
  }

  function chooseFrom(next: AccountOption | null) {
    if (next) {
      setValue("fromCurrency", next.currency as CurrencyCode, { shouldDirty: true });
      // To never offers From's account, so choosing it in From clears To.
      if (getValues("toAccountId") === next.id) {
        setValue("toAccountId", "", { shouldDirty: true });
      }
    }
    recheck();
  }

  function chooseTo(next: AccountOption | null) {
    if (next) {
      setValue("toCurrency", next.currency as CurrencyCode, { shouldDirty: true });
    }
    recheck();
  }

  function addCreated(created: AccountOption) {
    // The new option must be in the select before it is chosen (unit 2.4's browser test finding).
    flushSync(() => setAccounts((list) => [...list, created].sort(byAccountName)));
    props.onAccountCreated?.(created);
  }

  const today = useSyncExternalStore(subscribeNever, todayIsoDate, serverToday);
  const latestDate = today ? latestTransactionDate(today) : undefined;
  useEffect(() => {
    if (isNew && today && !getValues("occurredOn")) {
      setValue("occurredOn", today);
    }
  }, [isNew, today, getValues, setValue]);

  // The Add dialog's tabs: From is the shared account.
  useImperativeHandle(
    ref,
    (): EntryFormHandle => ({
      getDraft: () => ({
        accountId: getValues("fromAccountId") ?? "",
        amount: getValues("amount") ?? "",
        occurredOn: getValues("occurredOn") ?? "",
      }),
      setDraft: (draft) => {
        const next = accounts.find((item) => item.id === draft.accountId) ?? null;
        const options = { shouldDirty: true, shouldValidate: isSubmitted };
        setValue("fromAccountId", next ? next.id : "", options);
        if (next) {
          setValue("fromCurrency", next.currency as CurrencyCode, options);
          if (getValues("toAccountId") === next.id) {
            setValue("toAccountId", "", options);
          }
        }
        setValue("amount", draft.amount, options);
        if (draft.occurredOn) {
          setValue("occurredOn", draft.occurredOn, options);
        }
      },
      addAccount: (created) => setAccounts((list) => withAccount(list, created)),
    }),
    [accounts, getValues, setValue, isSubmitted],
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      <AccountField
        accounts={accounts}
        value={fromAccountId}
        registration={form.register("fromAccountId", {
          onChange: (event: { target: { value: string } }) =>
            chooseFrom(accounts.find((item) => item.id === event.target.value) ?? null),
        })}
        preferredCurrency={props.preferredCurrency}
        onCreated={(created) => {
          addCreated(created);
          setValue("fromAccountId", created.id, { shouldDirty: true, shouldValidate: isSubmitted });
          chooseFrom(created);
        }}
        error={errors.fromAccountId?.message ?? errors.fromCurrency?.message}
        idPrefix={idPrefix}
        field="from"
        label="From"
      />
      <AccountField
        accounts={toOptions}
        value={toAccountId}
        registration={form.register("toAccountId", {
          onChange: (event: { target: { value: string } }) =>
            chooseTo(accounts.find((item) => item.id === event.target.value) ?? null),
        })}
        preferredCurrency={props.preferredCurrency}
        onCreated={(created) => {
          addCreated(created);
          setValue("toAccountId", created.id, { shouldDirty: true, shouldValidate: isSubmitted });
          chooseTo(created);
        }}
        error={errors.toAccountId?.message ?? errors.toCurrency?.message}
        idPrefix={idPrefix}
        field="to"
        label="To"
      />
      <AmountField
        id={`${idPrefix}-amount`}
        label="Amount"
        registration={form.register("amount")}
        currency={from?.currency ?? null}
        error={errors.amount?.message}
      />
      {crossCurrency ? (
        <AmountField
          id={`${idPrefix}-to-amount`}
          label="Amount received"
          registration={form.register("toAmount")}
          currency={to.currency}
          error={errors.toAmount?.message}
          description={`What arrived in ${to.name}, after any conversion.`}
        />
      ) : null}
      <AmountField
        id={`${idPrefix}-fee`}
        label="Fee (optional)"
        registration={form.register("fee")}
        currency={from?.currency ?? null}
        error={errors.fee?.message}
        description={from ? `Saved as an expense on ${from.name}.` : "Saved as an expense on the From account."}
      />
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
      <FormField id={`${idPrefix}-note`} label="Note (optional)" error={errors.note?.message}>
        {(control) => (
          <Input
            {...control}
            {...form.register("note")}
            type="text"
            autoComplete="off"
            maxLength={TRANSFER_NOTE_MAX_LENGTH}
            placeholder="Such as Credit card payment"
            className={authInputClass}
          />
        )}
      </FormField>
      {extraFields}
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
              {busyLabel ?? "Saving…"}
            </>
          ) : isNew ? (
            "Add transfer"
          ) : (
            "Save changes"
          )}
        </button>
      </div>
    </form>
  );
}

// The values a transfer form starts with: the saved transfer's for Edit.
export function transferFormValues(transfer: {
  sent: { account: { id: string } | null; amount: string; currency: string };
  received: { account: { id: string } | null; amount: string; currency: string };
  fee: { amount: string } | null;
  occurredOn: string;
  note: string | null;
}): TransferInput {
  return {
    fromAccountId: transfer.sent.account?.id ?? "",
    toAccountId: transfer.received.account?.id ?? "",
    fromCurrency: transfer.sent.currency as CurrencyCode,
    toCurrency: transfer.received.currency as CurrencyCode,
    amount: transfer.sent.amount,
    toAmount: transfer.received.amount,
    fee: transfer.fee?.amount ?? "",
    occurredOn: transfer.occurredOn,
    note: transfer.note ?? "",
  };
}
