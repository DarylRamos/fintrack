"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useContext, useRef, useState, useTransition } from "react";

import { settingsPrimaryButtonClass } from "@/components/settings/styles";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { StatusToast, useDoneParam, useStatusMessage } from "@/components/status/status-message";
import { TransferForm } from "@/components/transfers/transfer-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import type { AccountOption, EntryFormHandle, TransactionFormHandle } from "./entry-draft";
import { keepDialogOpenForOpenList, TransactionForm, type TransactionFormLists } from "./transaction-form";
import { type EntryType, TypeControl } from "./type-control";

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
//
// Unit 2.5 (Question A): the dialog has three tabs, Expense, Income and Transfer. Both forms stay
// mounted while the dialog is open and the other tab's form is hidden, so each keeps its own fields;
// switching carries the shared ones (Account ↔ From, Amount, Date) across (entry-draft.ts). An account
// made with New account in either form joins the other's list too.

export const DONE_MESSAGES: Readonly<Record<string, string>> = {
  deleted: "Transaction deleted.",
  "transfer-deleted": "Transfer deleted.",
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

function initialTransfer(lists: TransactionFormLists) {
  const only = lists.accounts.length === 1 ? lists.accounts[0] : null;
  const currency = only ? (only.currency as CurrencyCode) : lists.preferredCurrency;
  return {
    fromAccountId: only?.id ?? "",
    toAccountId: "",
    fromCurrency: currency,
    toCurrency: lists.preferredCurrency,
    amount: "",
    toAmount: "",
    fee: "",
    occurredOn: "",
    note: "",
  };
}

export function AddTransactionArea({ lists, children }: { lists: TransactionFormLists; children: ReactNode }) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  useDoneParam(DONE_MESSAGES, show);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<EntryType>("expense");
  const transactionForm = useRef<TransactionFormHandle>(null);
  const transferForm = useRef<EntryFormHandle>(null);
  const [, startTransition] = useTransition();
  // The phone's back gesture closes the dialog (owner's UI change of 2026-12-01).
  useCloseOnBack(open, () => setOpen(false));

  function openAdd() {
    show(null);
    setTab("expense");
    setOpen(true);
  }

  // Carries the shared draft into the tab being opened.
  function switchTab(next: EntryType) {
    const transaction = transactionForm.current;
    const transfer = transferForm.current;
    if (next === tab || !transaction || !transfer) {
      setTab(next);
      return;
    }
    if (next === "transfer") {
      transfer.setDraft(transaction.getDraft());
    } else {
      if (tab === "transfer") {
        transaction.setDraft(transfer.getDraft());
      }
      transaction.setType(next);
    }
    setTab(next);
  }

  function saved(message: string) {
    setOpen(false);
    startTransition(() => {
      show(message);
      router.refresh();
    });
  }

  function accountCreated(account: AccountOption, other: EntryFormHandle | null) {
    other?.addAccount(account);
    startTransition(() => router.refresh());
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
            <DialogDescription className="sr-only">
              Record an expense, an income, or a transfer between your accounts.
            </DialogDescription>
          </DialogHeader>
          <TypeControl value={tab} onValueChange={switchTab} idPrefix="add-entry" />
          <div hidden={tab === "transfer"}>
            <TransactionForm
              mode="new"
              ref={transactionForm}
              showType={false}
              {...lists}
              initial={initialValues(lists)}
              onSaved={() => saved("Transaction added.")}
              onCancel={() => setOpen(false)}
              onAccountCreated={(account) => accountCreated(account, transferForm.current)}
            />
          </div>
          <div hidden={tab !== "transfer"}>
            <TransferForm
              mode="new"
              ref={transferForm}
              accounts={lists.accounts}
              preferredCurrency={lists.preferredCurrency}
              initial={initialTransfer(lists)}
              onSaved={() => saved("Transfer added.")}
              onCancel={() => setOpen(false)}
              onAccountCreated={(account) => accountCreated(account, transactionForm.current)}
            />
          </div>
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
