"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { ReceiptsCard } from "@/components/attachments/receipts-card";
import type { ReceiptItem } from "@/components/attachments/receipt-text";
import { DetailCard, DetailItem, DetailList } from "@/components/details/detail-parts";
import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { StatusToast, useStatusMessage } from "@/components/status/status-message";
import type { AccountOption } from "@/components/transactions/entry-draft";
import { keepDialogOpenForOpenList } from "@/components/transactions/transaction-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { TransferSide, TransferView } from "@/lib/db/transfers";
import { formatCalendarDate } from "@/lib/dates";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import { DeleteTransfer } from "./delete-transfer";
import { TransferForm, transferFormValues } from "./transfer-form";
import { isIncomplete, pageAccountName, plainAmount } from "./transfer-text";

// A transfer's own page (unit 2.5): a toolbar with Edit and Delete, then one card with the amount sent
// (no sign: it's neither income nor spending) and the details. Edit opens the transfer form in a dialog;
// after a save the dialog closes and the status and the refreshed page land together (one transition).
// A transfer that lost a side (its account deleted with its history) has no Edit, only Delete. Unit 2.7:
// a Receipts card under the details (Question A), the same on an incomplete transfer. See
// context/feature-specs/phase-2/2.5-transfers.md, Transfer page, and 2.7-receipt-attachments.md.

export interface TransferDetailsViewProps {
  transfer: TransferView;
  // The Edit form's accounts: active ones plus this transfer's archived or deleted ones.
  accounts: readonly AccountOption[];
  preferredCurrency: CurrencyCode;
  // Unit 2.7: its finished receipts, oldest first.
  receipts: readonly ReceiptItem[];
}

const buttonWidth = "w-full sm:w-auto";

const linkClass =
  "rounded-sm font-medium text-ink underline underline-offset-4 hover:text-ink-muted focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none";

// A side's account: a link to its page, "(archived)" after an archived one; a deleted one as plain text
// with "(deleted)"; a missing side as "Deleted account".
function SideAccount({ side }: { side: TransferSide }) {
  const account = side.account;
  if (!account || account.deleted) {
    return <span className={account ? undefined : "text-ink-muted"}>{pageAccountName(side)}</span>;
  }
  return (
    <>
      <Link href={`/accounts/${account.id}`} className={linkClass}>
        {account.name}
      </Link>
      {account.archived ? <span className="text-ink-muted"> (archived)</span> : null}
    </>
  );
}

export function TransferDetailsView({ transfer, accounts, preferredCurrency, receipts }: TransferDetailsViewProps) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  const [editing, setEditing] = useState(false);
  const [, startTransition] = useTransition();
  // The phone's back gesture closes the Edit dialog.
  useCloseOnBack(editing, () => setEditing(false));
  const incomplete = isIncomplete(transfer);
  const crossCurrency = transfer.sent.currency !== transfer.received.currency;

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
        <div className="flex flex-col gap-3 sm:flex-row">
          {incomplete ? null : (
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
          )}
          <DeleteTransfer
            id={transfer.id}
            hasFee={transfer.fee !== null}
            incomplete={incomplete}
            hasReceipts={receipts.length > 0}
          />
        </div>
      </div>
      <DetailCard>
        <div className="flex flex-col gap-1">
          <p className="text-xs text-ink-muted">Amount</p>
          <p className="text-2xl font-semibold text-ink tabular-nums">{plainAmount(transfer.sent)}</p>
        </div>
        <DetailList>
          <DetailItem label="From">
            <SideAccount side={transfer.sent} />
          </DetailItem>
          <DetailItem label="To">
            <SideAccount side={transfer.received} />
          </DetailItem>
          {crossCurrency ? (
            <DetailItem label="Amount received">
              <span className="tabular-nums">{plainAmount(transfer.received)}</span>
            </DetailItem>
          ) : null}
          <DetailItem label="Fee">
            {transfer.fee ? (
              <Link href={`/transactions/${transfer.fee.transactionId}`} className={cn(linkClass, "tabular-nums")}>
                {plainAmount({ amount: transfer.fee.amount, currency: transfer.sent.currency })}
              </Link>
            ) : (
              <span className="text-ink-muted">None</span>
            )}
          </DetailItem>
          <DetailItem label="Date">{formatCalendarDate(transfer.occurredOn)}</DetailItem>
          <DetailItem label="Note">{transfer.note ?? <span className="text-ink-muted">None</span>}</DetailItem>
        </DetailList>
      </DetailCard>
      <ReceiptsCard parent={{ kind: "transfer", id: transfer.id }} receipts={receipts} onStatus={show} />
      {incomplete ? null : (
        <Dialog open={editing} onOpenChange={setEditing}>
          <DialogContent
            onEscapeKeyDown={keepDialogOpenForOpenList}
            className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-xl md:p-6"
          >
            <DialogHeader className="pr-8">
              <DialogTitle>Edit transfer</DialogTitle>
              <DialogDescription className="sr-only">Change this transfer&apos;s details.</DialogDescription>
            </DialogHeader>
            <TransferForm
              mode="edit"
              id={transfer.id}
              accounts={accounts}
              preferredCurrency={preferredCurrency}
              initial={transferFormValues(transfer)}
              onSaved={onSaved}
              onCancel={() => setEditing(false)}
              // An account added with New account joins the page's data, so the next opening offers it.
              onAccountCreated={() => startTransition(() => router.refresh())}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
