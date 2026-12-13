"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";

import { AccountFormDialog } from "@/components/accounts/account-form-dialog";
import { accountOptionLabel } from "@/components/accounts/account-text";
import { FormField } from "@/components/auth/form-field";
import { selectClass } from "@/components/auth/styles";
import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { AccountView } from "@/lib/db/accounts";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import type { AccountOption } from "./entry-draft";

// The transaction form's Account field (unit 2.4, Question C): a required native select, styled as the
// Category select, with the placeholder "Choose an account" (not selectable once another is chosen), then
// the accounts the form passes (active ones; on the edit page also the transaction's archived one), as
// "<name> · <CUR>". New account, beside it (under it on phones), opens the shared add-account dialog; the
// new account is handed to `onCreated`, which adds it to the form's list and selects it, so the rest of
// the form keeps what was typed. See context/feature-specs/phase-2/2.4-accounts.md, Pages and UI. The transfer
// form (unit 2.5) uses it twice, as From and To, with its own label and placeholder.
export function AccountField({
  accounts,
  value,
  registration,
  preferredCurrency,
  onCreated,
  error,
  idPrefix = "transaction",
  field = "account",
  label = "Account",
  placeholder = "Choose an account",
}: {
  accounts: readonly AccountOption[];
  value: string;
  registration: UseFormRegisterReturn;
  preferredCurrency: CurrencyCode;
  onCreated: (account: AccountView) => void;
  error?: string;
  // Keeps the field's IDs apart from another form's (see the Category field).
  idPrefix?: string;
  // The ID's last part, so one form can hold two of these ("from", "to").
  field?: string;
  label?: string;
  placeholder?: string;
}) {
  const [adding, setAdding] = useState(false);

  return (
    <FormField id={`${idPrefix}-${field}`} label={label} error={error}>
      {(control) => (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <NativeSelect {...control} {...registration} className={cn(selectClass, "sm:w-72")}>
            <NativeSelectOption value="" disabled={value !== ""}>
              {placeholder}
            </NativeSelectOption>
            {accounts.map((account) => (
              <NativeSelectOption key={account.id} value={account.id}>
                {accountOptionLabel(account)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className={cn(settingsOutlineButtonClass, "w-full shrink-0 sm:w-auto")}
          >
            <Plus className="size-4" aria-hidden="true" />
            New account
            {/* Two of these in one form need telling apart by name. */}
            {label === "Account" ? null : <span className="sr-only">{` for ${label}`}</span>}
          </button>
          <AccountFormDialog
            open={adding}
            onOpenChange={setAdding}
            account={null}
            preferredCurrency={preferredCurrency}
            onSaved={(account) => {
              setAdding(false);
              onCreated(account);
            }}
          />
        </div>
      )}
    </FormField>
  );
}
