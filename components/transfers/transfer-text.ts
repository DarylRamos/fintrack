import { entryAccountName } from "@/components/accounts/account-text";
import { signedAmount } from "@/components/transactions/amount-text";
import type { TransferSideName } from "@/lib/db/history";
import type { TransferSide, TransferView } from "@/lib/db/transfers";
import { isSupportedCurrency } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// A transfer's wording (unit 2.5), kept apart from the components so it is unit-tested directly. No
// hooks or data access. In the list each side is its own row (owner's answer G): "Sent to BDO debit"
// with a minus on the From account, "Received from Cash" with a plus on the To account. The signs show
// direction only; no total counts a transfer. See context/feature-specs/phase-2/2.5-transfers.md, Pages and UI.

// The other account's name in a row: "Cash", "Cash (deleted)", or "a deleted account" when that side
// was deleted with its account's history.
export function sideAccountName(side: TransferSide): string {
  return side.account ? entryAccountName(side.account) : "a deleted account";
}

// An account's name on the transfer's page: as in a row, but "Deleted account" for a missing side.
export function pageAccountName(side: TransferSide): string {
  return side.account ? entryAccountName(side.account) : "Deleted account";
}

// An unsigned amount ("SGD 100.00"); a code no longer in the list prints as the code and the digits.
export function plainAmount(side: Pick<TransferSide, "amount" | "currency">): string {
  return isSupportedCurrency(side.currency) ? formatMoney(side.amount, side.currency) : `${side.currency} ${side.amount}`;
}

export interface TransferRowText {
  title: string;
  // The row's own account: the From account on the sent row, the To account on the received row.
  account: string;
  amount: string;
}

export function transferRowText(transfer: TransferView, side: TransferSideName): TransferRowText {
  if (side === "sent") {
    return {
      title: `Sent to ${sideAccountName(transfer.received)}`,
      account: sideAccountName(transfer.sent),
      amount: signedAmount({ type: "expense", amount: transfer.sent.amount, currency: transfer.sent.currency }),
    };
  }
  return {
    title: `Received from ${sideAccountName(transfer.sent)}`,
    account: sideAccountName(transfer.received),
    amount: signedAmount({ type: "income", amount: transfer.received.amount, currency: transfer.received.currency }),
  };
}

// The row's accessible name, like a transaction row's: "Sent to BDO debit, transfer, Cash, -SGD 100.00,
// 27 Nov 2026", then the note when there is one.
export function transferRowLabel(text: TransferRowText, date: string, note: string | null): string {
  return [text.title, "transfer", text.account, text.amount, date, note].filter(Boolean).join(", ");
}

// Whether a transfer has lost a side (its account deleted with its history): it can't be edited then.
export function isIncomplete(transfer: Pick<TransferView, "sent" | "received">): boolean {
  return transfer.sent.account === null || transfer.received.account === null;
}

// The delete dialog's text (unit 2.5, owner's answer H): the transfer goes whole, its sent side,
// received side and fee together, and the balances move back. With one side already gone, only the
// remaining account's balance changes.
// Unit 2.7: its receipts go with it too.
export function deleteTransferText({
  hasFee,
  incomplete,
  hasReceipts = false,
}: {
  hasFee: boolean;
  incomplete: boolean;
  hasReceipts?: boolean;
}): string {
  const parts = [hasFee ? "its fee" : null, hasReceipts ? "its receipts" : null].filter(Boolean);
  const what = parts.length > 0 ? `It's removed for good, with ${parts.join(" and ")},` : "It's removed for good,";
  const balances = incomplete ? "the remaining account's balance changes" : "both accounts' balances change";
  return `${what} and ${balances}. This can't be undone.`;
}
