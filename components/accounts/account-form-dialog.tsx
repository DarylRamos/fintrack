"use client";

import { LoaderCircle } from "lucide-react";
import type { FormEvent } from "react";

import { createAccount, updateAccount } from "@/app/(app)/accounts/actions";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass, selectClass } from "@/components/auth/styles";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ACCOUNT_KIND_LABELS, ACCOUNT_KINDS, DEFAULT_ACCOUNT_KIND } from "@/lib/accounts/kinds";
import type { AccountView } from "@/lib/db/accounts";
import { currencyName, SUPPORTED_CURRENCIES, type CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";
import { ACCOUNT_NAME_MAX_LENGTH, accountSchema, type AccountInput } from "@/lib/validation/account";

// The add and edit account dialog (unit 2.4), shared by the Accounts page and the transaction form's New
// account button. The form lives inside the dialog's content, so each opening starts from fresh values.
// The content is portalled, but React still bubbles its `submit` event up the component tree to an
// enclosing transaction form, so the dialog's form stops it. On success it hands the saved account to
// `onSaved`; the caller refreshes or adds it to its own list (no server refresh, Server Actions). See
// context/feature-specs/phase-2/2.4-accounts.md, Pages and UI.

export interface AccountFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // null to add an account.
  account: AccountView | null;
  // A new account starts in the preferred currency.
  preferredCurrency: CurrencyCode;
  onSaved: (account: AccountView) => void;
}

function initialValues(account: AccountView | null, preferredCurrency: CurrencyCode): AccountInput {
  if (!account) {
    return { name: "", kind: DEFAULT_ACCOUNT_KIND, currency: preferredCurrency, openingBalance: "" };
  }
  return {
    name: account.name,
    kind: account.kind,
    // A stored code no longer in the list (only if the list shrinks) is kept as it is, so saving asks for
    // a supported currency rather than changing it silently.
    currency: account.currency as CurrencyCode,
    openingBalance: account.openingBalance,
  };
}

function AccountForm({
  account,
  preferredCurrency,
  onSaved,
  onCancel,
}: Omit<AccountFormDialogProps, "open" | "onOpenChange"> & { onCancel: () => void }) {
  const isNew = account === null;
  // Transactions and transfers both tie the account's currency (unit 2.5).
  const currencyLocked = account !== null && account.transactionCount + account.transferCount > 0;
  const { form, formError, pending, onSubmit } = useAuthForm(
    accountSchema,
    async (input) => {
      const result = account === null ? await createAccount(input) : await updateAccount(account.id, input);
      if ("error" in result) {
        return result;
      }
      onSaved(result.data);
      return undefined;
    },
    initialValues(account, preferredCurrency),
  );
  const { errors } = form.formState;

  function submit(event: FormEvent<HTMLFormElement>) {
    // Keep the submit from reaching an enclosing transaction form (the React tree, not the DOM).
    event.stopPropagation();
    void onSubmit(event);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      <FormField id="account-name" label="Name" error={errors.name?.message}>
        {(control) => (
          <Input
            {...control}
            {...form.register("name")}
            type="text"
            autoComplete="off"
            maxLength={ACCOUNT_NAME_MAX_LENGTH}
            placeholder="Such as BDO debit card"
            className={authInputClass}
          />
        )}
      </FormField>
      <FormField id="account-kind" label="Kind" error={errors.kind?.message}>
        {(control) => (
          <NativeSelect {...control} {...form.register("kind")} className={selectClass}>
            {ACCOUNT_KINDS.map((kind) => (
              <NativeSelectOption key={kind} value={kind}>
                {ACCOUNT_KIND_LABELS[kind]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormField
        id="account-currency"
        label="Currency"
        description={currencyLocked ? "Used by transactions or transfers, so it can't change." : undefined}
        error={errors.currency?.message}
      >
        {(control) => (
          <NativeSelect
            {...control}
            {...form.register("currency", {
              // The opening balance's error depends on the currency ("12.50" in JPY).
              onChange: () => {
                if (form.formState.isSubmitted) {
                  void form.trigger("openingBalance");
                }
              },
            })}
            disabled={currencyLocked}
            className={cn(selectClass, "[&>select]:disabled:cursor-not-allowed [&>select]:disabled:opacity-60")}
          >
            {SUPPORTED_CURRENCIES.map((code) => (
              <NativeSelectOption key={code} value={code}>
                {`${code} – ${currencyName(code)}`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <FormField
        id="account-opening-balance"
        label="Opening balance"
        description="What it held before you started using FinTrack. For money you owe, such as on a credit card, start with a minus."
        error={errors.openingBalance?.message}
      >
        {(control) => (
          <Input
            {...control}
            {...form.register("openingBalance")}
            type="text"
            // "text", not "decimal", so phones offer a minus sign.
            inputMode="text"
            autoComplete="off"
            placeholder="0.00"
            className={cn(authInputClass, "tabular-nums")}
          />
        )}
      </FormField>
      <DialogFooter className="mx-0 mb-0 flex flex-col-reverse gap-3 rounded-none border-0 bg-transparent p-0 sm:flex-row sm:justify-end">
        <button type="button" disabled={pending} onClick={onCancel} className={settingsOutlineButtonClass}>
          Cancel
        </button>
        <button type="submit" disabled={pending} aria-disabled={pending} className={settingsPrimaryButtonClass}>
          {pending ? (
            <>
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Saving…
            </>
          ) : isNew ? (
            "Add account"
          ) : (
            "Save changes"
          )}
        </button>
      </DialogFooter>
    </form>
  );
}

export function AccountFormDialog({ open, onOpenChange, account, preferredCurrency, onSaved }: AccountFormDialogProps) {
  // The phone's back gesture closes the dialog, the top one only when it opens over Add transaction.
  useCloseOnBack(open, () => onOpenChange(false));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-md md:p-6">
        <DialogHeader className="pr-8">
          <DialogTitle>{account ? "Edit account" : "Add account"}</DialogTitle>
          <DialogDescription className="sr-only">
            {account ? "Change this account's details." : "Add an account you pay with or keep money in."}
          </DialogDescription>
        </DialogHeader>
        <AccountForm
          account={account}
          preferredCurrency={preferredCurrency}
          onSaved={onSaved}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
