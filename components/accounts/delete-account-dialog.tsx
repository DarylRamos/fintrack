"use client";

import { LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { deleteAccount } from "@/app/(app)/accounts/actions";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass } from "@/components/auth/styles";
import { recurringCountText } from "@/components/recurring/recurring-text";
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

import { hasHistory, historyText } from "./account-text";

// Deleting an account (unit 2.4; unit 2.5's owner's answers F, F1, F2 and F4). An unused one asks once.
// An archived one with history (transactions or transfers) offers a checkbox, "Also delete its
// transactions", and always asks for its name, checked or not; Delete stays off until the name matches
// (ignoring case and surrounding spaces), and the server checks it again.
// - Unchecked, the account is hidden and its history stays, shown as "<name> (deleted)".
// - Checked, its income, expenses, fees and its side of each transfer go; the other account keeps its
//   side, so no other balance changes.
// An active one with history has no Delete; if an entry was added meanwhile, the action's IN_USE
// message shows here. On success the action redirects to the list, which says what was deleted. See
// context/feature-specs/phase-2/2.5-transfers.md, Accounts.

// Whether deleting `account` needs the typed name and offers the checkbox.
export function needsConfirmation(account: Pick<AccountView, "archived" | "transactionCount" | "transferCount">): boolean {
  return account.archived && hasHistory(account);
}

// The note under the checkbox and the button's label, for each choice.
export function deleteAccountWording(
  name: string,
  { confirm, withHistory }: { confirm: boolean; withHistory: boolean },
): { note: string | null; button: string } {
  if (!confirm) {
    return { note: null, button: "Delete" };
  }
  if (!withHistory) {
    return { note: `They stay in your history, shown as “${name} (deleted)”.`, button: "Delete account" };
  }
  return {
    note:
      "Its income, expenses, fees and its side of each transfer are deleted for good, with their receipts. " +
      "Transfers keep the other account’s side and their receipts, so your other accounts’ balances don’t " +
      "change. This can’t be undone.",
    button: "Delete account and transactions",
  };
}

// Unit 4.1b (Question H): "Its 2 recurring transactions are deleted too.", whichever delete is chosen.
export function rulesDeletedText(ruleCount: number): string | null {
  if (ruleCount === 0) {
    return null;
  }
  return ruleCount === 1 ? "Its recurring transaction is deleted too." : `Its ${recurringCountText(ruleCount)} are deleted too.`;
}

export function DeleteAccountContent({
  account,
  ruleCount = 0,
  onCancel,
  onPendingChange,
}: {
  account: AccountView;
  // Unit 4.1b: its recurring rules, paused and ended ones included.
  ruleCount?: number;
  onCancel: () => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const [typed, setTyped] = useState("");
  const [deleteHistory, setDeleteHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const confirm = needsConfirmation(account);
  const ready = !confirm || nameMatches(typed, account.name);
  const withHistory = confirm && deleteHistory;
  const wording = deleteAccountWording(account.name, { confirm, withHistory });

  function onDelete() {
    setError(null);
    setFieldError(null);
    onPendingChange(true);
    startTransition(async () => {
      const result = await deleteAccount(account.id, {
        deleteHistory: withHistory,
        confirmName: confirm ? typed : null,
      });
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

  return (
    <>
      <DialogHeader className="pr-8">
        <DialogTitle>Delete this account?</DialogTitle>
        <DialogDescription>
          {account.name} is removed from your accounts. Your other accounts keep their balances.
          {ruleCount > 0 ? <> {rulesDeletedText(ruleCount)}</> : null}
          {confirm ? null : <> This can&apos;t be undone.</>}
        </DialogDescription>
      </DialogHeader>
      <FormAlert message={error} />
      {confirm ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink sm:min-h-0">
              <input
                type="checkbox"
                checked={deleteHistory}
                onChange={(event) => setDeleteHistory(event.target.checked)}
                aria-describedby="delete-account-history-note"
                className="size-4 shrink-0 cursor-pointer rounded-sm border border-line accent-action focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:outline-none"
              />
              Also delete its transactions
            </label>
            <p className="pl-7 text-xs text-ink-muted">{historyText(account)}</p>
          </div>
          <p id="delete-account-history-note" className="text-sm text-ink-muted">
            {wording.note}
          </p>
          <div className="flex flex-col gap-2">
            <p className="text-sm text-ink">
              Account name: <span className="font-medium break-words">{account.name}</span>
            </p>
            <FormField
              id="delete-account-confirm"
              label="Type the account's name to confirm"
              error={fieldError ?? undefined}
            >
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
          ) : (
            wording.button
          )}
        </button>
      </DialogFooter>
    </>
  );
}

export function DeleteAccountDialog({
  account,
  ruleCount = 0,
  open,
  onOpenChange,
}: {
  account: AccountView | null;
  ruleCount?: number;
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
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-md md:p-6">
        {account ? (
          <DeleteAccountContent
            account={account}
            ruleCount={ruleCount}
            onCancel={() => onOpenChange(false)}
            onPendingChange={setPending}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
