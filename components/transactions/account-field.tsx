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

// The transaction form's Account field (unit 2.4, Question C): a required native select, styled as the
// Category select, with the placeholder "Choose an account" (not selectable once another is chosen), then
// the accounts the form passes (active ones; on the edit page also the transaction's archived one), as
// "<name> · <CUR>". New account, beside it (under it on phones), opens the shared add-account dialog; the
// new account is handed to `onCreated`, which adds it to the form's list and selects it, so the rest of
// the form keeps what was typed. See context/feature-specs/2.4-accounts.md, Pages and UI.
export function AccountField({
  accounts,
  value,
  registration,
  preferredCurrency,
  onCreated,
  error,
  idPrefix = "transaction",
}: {
  accounts: readonly AccountView[];
  value: string;
  registration: UseFormRegisterReturn;
  preferredCurrency: CurrencyCode;
  onCreated: (account: AccountView) => void;
  error?: string;
  // Keeps the field's IDs apart from another form's (see the Category field).
  idPrefix?: string;
}) {
  const [adding, setAdding] = useState(false);

  return (
    <FormField id={`${idPrefix}-account`} label="Account" error={error}>
      {(control) => (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <NativeSelect {...control} {...registration} className={cn(selectClass, "sm:w-72")}>
            <NativeSelectOption value="" disabled={value !== ""}>
              Choose an account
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
