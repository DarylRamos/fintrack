"use client";

import { ArrowLeftRight, Pencil, Repeat } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { ReceiptsCard } from "@/components/attachments/receipts-card";
import { NO_RATE_FOR_DATE } from "@/components/money/conversion-text";
import { ConvertedAmount } from "@/components/money/converted-amount";
import { repeatsLine } from "@/components/recurring/recurring-text";
import type { ReceiptItem } from "@/components/attachments/receipt-text";
import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { DetailCard, DetailItem, DetailList } from "@/components/details/detail-parts";
import { StatusToast, useStatusMessage } from "@/components/status/status-message";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { CategoryView } from "@/lib/categories/starter";
import type { RuleLink, TransactionView } from "@/lib/db/transactions";
import type { ConvertedFigure } from "@/lib/fx/conversion";
import { formatCalendarDate } from "@/lib/dates";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import { signedAmount, TYPE_LABELS } from "./amount-text";
import { DeleteTransaction } from "./delete-transaction";
import type { AccountOption } from "./entry-draft";
import { keepDialogOpenForOpenList, TransactionForm } from "./transaction-form";

// A transaction's own page (owner's UI change of 2026-11-29; it replaces unit 2.2's edit page): a toolbar
// with Edit and Delete (status messages pop up in the lower right), then one card with the signed amount and the details. The
// description is the page's title. Edit opens the transaction form in a dialog; after a save the dialog
// closes and the status and the refreshed page land together (one transition, as on Accounts). The form
// lives inside the dialog's content, so each opening starts from the saved values. Delete asks first,
// then the action redirects to the list. See context/ui-context.md → Transactions. A transfer's fee
// (unit 2.5, C2) has no Edit or Delete: it changes only through its transfer, which it links to. A
// deleted account (F1) shows as "<name> (deleted)", as plain text: its page is gone. Unit 2.7: a Receipts
// card under the details, except on a fee (its receipts go on its transfer, Question A). Unit 3.3: under
// the amount, its value in the preferred currency at the rate for its own date, when it is in another
// currency.

export interface TransactionDetailsViewProps {
  transaction: TransactionView;
  // The Edit form's lists: the user's categories, earlier tag names, and the active accounts plus this
  // transaction's own if it is archived (unit 2.4).
  categories: readonly CategoryView[];
  tagSuggestions: readonly string[];
  accounts: readonly AccountOption[];
  preferredCurrency: CurrencyCode;
  // Unit 2.7: its finished receipts, oldest first (none on a fee).
  receipts: readonly ReceiptItem[];
  // Unit 3.3: the amount in the preferred currency, at its date's rate.
  converted: ConvertedFigure;
  // Unit 4.1b: the recurring rule that added it, or null (none, or its rule was deleted).
  ruleLink?: RuleLink | null;
}

const linkClass =
  "rounded-sm font-medium text-ink underline underline-offset-4 hover:text-ink-muted focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none";

const buttonWidth = "w-full sm:w-auto";

export function TransactionDetailsView({
  transaction,
  categories,
  tagSuggestions,
  accounts,
  preferredCurrency,
  receipts,
  converted,
  ruleLink = null,
}: TransactionDetailsViewProps) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  const [editing, setEditing] = useState(false);
  const [, startTransition] = useTransition();
  // The phone's back gesture closes the Edit dialog (owner's UI change of 2026-12-01).
  useCloseOnBack(editing, () => setEditing(false));
  const { type, amount, occurredOn, description, tags, transferId } = transaction;

  function onSaved() {
    setEditing(false);
    startTransition(() => {
      show("Changes saved.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
        {transferId ? null : (
          <div className="flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                show(null);
                setEditing(true);
              }}
              className={cn(settingsOutlineButtonClass, buttonWidth)}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </button>
            <DeleteTransaction id={transaction.id} hasReceipts={receipts.length > 0} />
          </div>
        )}
      </div>
      <DetailCard>
        <div className="flex flex-col gap-1">
          <p className="text-xs text-ink-muted">Amount</p>
          <p className="text-2xl font-semibold text-ink tabular-nums">{signedAmount(transaction)}</p>
          <ConvertedAmount figure={converted} currency={preferredCurrency} sign={type} missingText={NO_RATE_FOR_DATE} />
        </div>
        <DetailList>
          <DetailItem label="Type">{TYPE_LABELS[type]}</DetailItem>
          <DetailItem label="Date">{formatCalendarDate(occurredOn)}</DetailItem>
          <DetailItem label="Account">
            {transaction.account.deleted ? (
              <>
                {transaction.account.name}
                <span className="text-ink-muted"> (deleted)</span>
              </>
            ) : (
              <>
                <Link href={`/accounts/${transaction.account.id}`} className={linkClass}>
                  {transaction.account.name}
                </Link>
                {transaction.account.archived ? <span className="text-ink-muted"> (archived)</span> : null}
              </>
            )}
          </DetailItem>
          <DetailItem label="Category">{transaction.category?.name ?? <span className="text-ink-muted">None</span>}</DetailItem>
          <DetailItem label="Tags">
            {tags.length === 0 ? (
              <span className="text-ink-muted">None</span>
            ) : (
              <span className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <span key={tag} className="rounded-md bg-fill px-1.5 py-0.5 text-xs font-medium text-ink">
                    {tag}
                  </span>
                ))}
              </span>
            )}
          </DetailItem>
        </DetailList>
      </DetailCard>
      {transferId ? null : (
        <ReceiptsCard parent={{ kind: "transaction", id: transaction.id }} receipts={receipts} onStatus={show} />
      )}
      {ruleLink ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <Repeat className="size-4 shrink-0" aria-hidden="true" />
          {repeatsLine(ruleLink)}
          <Link href={`/transactions/recurring/${ruleLink.ruleId}`} className={linkClass}>
            View recurring transaction
          </Link>
        </p>
      ) : null}
      {transferId ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
          <ArrowLeftRight className="size-4 shrink-0" aria-hidden="true" />
          This fee belongs to a transfer.
          <Link href={`/transactions/transfers/${transferId}`} className={linkClass}>
            View transfer
          </Link>
        </p>
      ) : null}
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent
          onEscapeKeyDown={keepDialogOpenForOpenList}
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-xl md:p-6"
        >
          <DialogHeader className="pr-8">
            <DialogTitle>Edit transaction</DialogTitle>
            <DialogDescription className="sr-only">Change this transaction&apos;s details.</DialogDescription>
          </DialogHeader>
          <TransactionForm
            mode="edit"
            id={transaction.id}
            categories={categories}
            tagSuggestions={tagSuggestions}
            accounts={accounts}
            preferredCurrency={preferredCurrency}
            initial={{
              type,
              amount,
              // A stored code no longer in the list (only if the list shrinks) is kept as it is, so saving
              // asks for a supported currency rather than changing it silently.
              currency: transaction.currency as CurrencyCode,
              occurredOn,
              description,
              accountId: transaction.account.id,
              categoryId: transaction.category?.id ?? "",
              tags,
            }}
            onSaved={onSaved}
            onCancel={() => setEditing(false)}
            // An account added with New account joins the page's data, so the next opening offers it.
            onAccountCreated={() => startTransition(() => router.refresh())}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
