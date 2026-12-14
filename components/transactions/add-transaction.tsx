"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useContext, useRef, useState, useTransition } from "react";

import { NO_RECEIPTS, ReceiptFilesField, type ChosenReceipts } from "@/components/attachments/receipt-files-field";
import { failureLine, uploadReceipt } from "@/components/attachments/receipt-upload";
import { settingsPrimaryButtonClass } from "@/components/settings/styles";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { StatusToast, useDoneParam, useStatusMessage } from "@/components/status/status-message";
import { TransferForm } from "@/components/transfers/transfer-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";
import type { ReceiptParentKind } from "@/lib/validation/attachment";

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
//
// Unit 2.7 (Question B): Receipts (optional), last in both forms. The chosen files belong to the dialog,
// so they stay when the tab changes and go with whichever entry is added. Saving comes first; then the
// files upload one at a time ("Uploading 1 of 2…"), and the dialog can't close meanwhile. A failed upload
// never undoes the save: the message says how many to add again from the entry's page. Saving is never
// retried, so nothing is added twice.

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
  const [receipts, setReceipts] = useState<ChosenReceipts>(NO_RECEIPTS);
  const [uploadLabel, setUploadLabel] = useState<string | null>(null);
  const uploading = uploadLabel !== null;
  // The phone's back gesture closes the dialog (owner's UI change of 2026-12-01), except mid-upload.
  useCloseOnBack(open, () => {
    if (!uploading) {
      setOpen(false);
    }
  });

  function openAdd() {
    show(null);
    setTab("expense");
    setReceipts(NO_RECEIPTS);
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
    setUploadLabel(null);
    startTransition(() => {
      show(message);
      router.refresh();
    });
  }

  // After the entry is saved: its receipts, one at a time. Each failure is reported; none undoes the save.
  // Unit 4.1b: an entry that repeats says how often ("Transaction added. It repeats every month.").
  async function savedWithReceipts(kind: ReceiptParentKind, id: string, repeats?: string) {
    const label = kind === "transaction" ? "Transaction added." : "Transfer added.";
    const repeatLine = repeats ? ` It repeats ${repeats}.` : "";
    const files = receipts.files;
    if (files.length === 0) {
      saved(label + repeatLine);
      return;
    }
    const failed: string[] = [];
    for (const [index, file] of files.entries()) {
      setUploadLabel(`Uploading ${index + 1} of ${files.length}…`);
      const outcome = await uploadReceipt({ kind, id }, file);
      if ("error" in outcome) {
        failed.push(failureLine(file.name, outcome.error));
      }
    }
    if (failed.length === 0) {
      saved(label + repeatLine);
      return;
    }
    const count = failed.length === 1 ? "1 receipt wasn't" : `${failed.length} receipts weren't`;
    saved(
      `${label.slice(0, -1)}, but ${count} uploaded. Add ${failed.length === 1 ? "it" : "them"} from the ${kind}'s page.` +
        repeatLine,
    );
  }

  const receiptsField = (idPrefix: string) => (
    <ReceiptFilesField idPrefix={idPrefix} value={receipts} onChange={setReceipts} disabled={uploading} />
  );

  function accountCreated(account: AccountOption, other: EntryFormHandle | null) {
    other?.addAccount(account);
    startTransition(() => router.refresh());
  }

  return (
    <OpenAddContext value={openAdd}>
      {children}
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!uploading) {
            setOpen(next);
          }
        }}
      >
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
              onSaved={(id, repeats) => savedWithReceipts("transaction", id, repeats)}
              extraFields={receiptsField("transaction")}
              busyLabel={uploadLabel}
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
              onSaved={(id) => savedWithReceipts("transfer", id)}
              extraFields={receiptsField("transfer")}
              busyLabel={uploadLabel}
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
