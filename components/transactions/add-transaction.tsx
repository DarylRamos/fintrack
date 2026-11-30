"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition, type ReactNode } from "react";

import { settingsPrimaryButtonClass } from "@/components/settings/styles";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { StatusToast, useDoneParam, useStatusMessage } from "@/components/status/status-message";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import { keepDialogOpenForOpenList, TransactionForm, type TransactionFormLists } from "./transaction-form";

// Add transaction on the Transactions list (owner's UI change of 2026-11-30; it was its own page, which
// now redirects here): the button opens the transaction form in a dialog, as Add account does on
// Accounts. The form lives inside the dialog's content, so each opening starts empty. After a save the
// dialog closes, and "Transaction added." pops up with the refreshed list (one transition). An account
// added with New account refreshes the list's data too, so the next opening offers it. The list's other
// message, "Transaction deleted.", comes from `?done=` after a delete on a transaction's page.
//
// The state lives in `AddTransactionArea`, which wraps the whole list, because the button moves: it is
// in the empty state's card before the first transaction and in the toolbar after it, and a component
// that moves is mounted again, which would lose the message (found by the browser test). See
// context/ui-context.md → Transactions.

export const DONE_MESSAGES: Readonly<Record<string, string>> = {
  deleted: "Transaction deleted.",
};

const addButtonClass = cn(settingsPrimaryButtonClass, "w-full sm:w-auto");

const OpenAddContext = createContext<() => void>(() => {});

// The accounts offered are the active ones (the page passes them). With exactly one, a new transaction
// starts at it; otherwise at "Choose an account", in the preferred currency until one is chosen.
function initialValues(lists: TransactionFormLists) {
  const only = lists.accounts.length === 1 ? lists.accounts[0] : null;
  return {
    type: "expense" as const,
    amount: "",
    currency: only ? (only.currency as CurrencyCode) : lists.preferredCurrency,
    // The date is set in the browser when the form mounts (its own "today", unit 2.2's Question B).
    occurredOn: "",
    description: "",
    accountId: only?.id ?? "",
    categoryId: "",
    tags: [],
  };
}

export function AddTransactionArea({ lists, children }: { lists: TransactionFormLists; children: ReactNode }) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  useDoneParam(DONE_MESSAGES, show);
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  // The phone's back gesture closes the dialog (owner's UI change of 2026-12-01).
  useCloseOnBack(open, () => setOpen(false));

  function openAdd() {
    show(null);
    setOpen(true);
  }

  return (
    <OpenAddContext value={openAdd}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onEscapeKeyDown={keepDialogOpenForOpenList}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-xl md:p-6"
        >
          <DialogHeader className="pr-8">
            <DialogTitle>Add transaction</DialogTitle>
            <DialogDescription className="sr-only">Record an income or an expense.</DialogDescription>
          </DialogHeader>
          <TransactionForm
            mode="new"
            {...lists}
            initial={initialValues(lists)}
            onSaved={() => {
              setOpen(false);
              startTransition(() => {
                show("Transaction added.");
                router.refresh();
              });
            }}
            onCancel={() => setOpen(false)}
            onAccountCreated={() => startTransition(() => router.refresh())}
          />
        </DialogContent>
      </Dialog>
      <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
    </OpenAddContext>
  );
}

export function AddTransactionButton() {
  const openAdd = useContext(OpenAddContext);
  return (
    <button type="button" onClick={openAdd} className={addButtonClass}>
      <Plus className="size-4" aria-hidden="true" />
      Add transaction
    </button>
  );
}
