"use client";

import { LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { deleteAccount } from "@/app/(app)/accounts/actions";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass } from "@/components/auth/styles";
import { settingsDangerButtonClass, settingsOutlineButtonClass } from "@/components/settings/styles";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AccountView } from "@/lib/db/accounts";
import { ACCOUNT_NAME_MAX_LENGTH, nameMatches } from "@/lib/validation/account";

import { transactionCountText } from "./account-text";

// Deleting an account (unit 2.4). An unused one asks once. An archived one with transactions (Question
// E2) states how many go with it and keeps its button off until the account's name is typed (ignoring
// case and surrounding spaces); the server checks the name again. An active one with transactions has
// no Delete; if a transaction was added meanwhile, the action's IN_USE message shows here. On success
// the action redirects to the list, which says what was deleted (owner's UI change of 2026-11-29). See
// context/feature-specs/2.4-accounts.md, Pages and UI.

// Whether deleting `account` also deletes transactions, and so needs the typed name.
export function needsConfirmation(account: Pick<AccountView, "archived" | "transactionCount">): boolean {
  return account.archived && account.transactionCount > 0;
}

function DeleteAccountContent({
  account,
  onCancel,
  onPendingChange,
}: {
  account: AccountView;
  onCancel: () => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const confirm = needsConfirmation(account);
  const ready = !confirm || nameMatches(typed, account.name);

  function onDelete() {
    setError(null);
    setFieldError(null);
    onPendingChange(true);
    startTransition(async () => {
      const result = await deleteAccount(account.id, confirm ? typed : null);
      onPendingChange(false);
      // Success redirects, so only an error comes back.
      if ("error" in result) {
        const nameError = result.error.fieldErrors?.confirmName?.[0];
        if (confirm && nameError) {
          setFieldError(nameError);
        } else {
          setError(nameError ?? result.error.message);
        }
      }
    });
  }

  const count = transactionCountText(account.transactionCount).toLowerCase();

  return (
    <>
      <DialogHeader className="pr-8">
        <DialogTitle>{confirm ? "Delete this account and its transactions?" : "Delete this account?"}</DialogTitle>
        <DialogDescription>
          {confirm ? (
            <>
              This deletes {account.name} and its {count} for good. Your history, balances and reports will no
              longer include them. This can&apos;t be undone.
            </>
          ) : (
            <>It&apos;s removed for good. This can&apos;t be undone.</>
          )}
        </DialogDescription>
      </DialogHeader>
      <FormAlert message={error} />
      {confirm ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink">
            Account name: <span className="font-medium break-words">{account.name}</span>
          </p>
          <FormField id="delete-account-confirm" label="Type the account's name to confirm" error={fieldError ?? undefined}>
            {(control) => (
              <Input
                {...control}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                type="text"
                autoComplete="off"
                maxLength={ACCOUNT_NAME_MAX_LENGTH + 10}
                className={authInputClass}
              />
            )}
          </FormField>
        </div>
      ) : null}
      <DialogFooter className="mx-0 mb-0 flex flex-col-reverse gap-3 rounded-none border-0 bg-transparent p-0 sm:flex-row sm:justify-end">
        <button type="button" disabled={pending} onClick={onCancel} className={settingsOutlineButtonClass}>
          Cancel
        </button>
        <button
          type="button"
          disabled={pending || !ready}
          aria-disabled={pending || !ready}
          onClick={onDelete}
          className={settingsDangerButtonClass}
        >
          {pending ? (
            <>
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Deleting…
            </>
          ) : confirm ? (
            "Delete account and transactions"
          ) : (
            "Delete"
          )}
        </button>
      </DialogFooter>
    </>
  );
}

export function DeleteAccountDialog({
  account,
  open,
  onOpenChange,
}: {
  account: AccountView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, setPending] = useState(false);
  // The phone's back gesture closes it too, except while the delete is under way.
  useCloseOnBack(open && account !== null, () => {
    if (!pending) {
      onOpenChange(false);
    }
  });
  return (
    <Dialog
      open={open && account !== null}
      onOpenChange={(next) => {
        if (!pending) {
          onOpenChange(next);
        }
      }}
    >
      <DialogContent className="rounded-xl p-4 sm:max-w-md md:p-6">
        {account ? (
          <DeleteAccountContent
            account={account}
            onCancel={() => onOpenChange(false)}
            onPendingChange={setPending}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
