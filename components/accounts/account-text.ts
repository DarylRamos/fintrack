import { ACCOUNT_KIND_LABELS } from "@/lib/accounts/kinds";
import type { AccountView } from "@/lib/db/accounts";
import { isSupportedCurrency } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// The Accounts page's wording (unit 2.4), kept apart from the components so it is unit-tested directly.
// No hooks or data access. See context/feature-specs/phase-2/2.4-accounts.md, Pages and UI.

// "No transactions", "1 transaction", "12 transactions".
export function transactionCountText(count: number): string {
  if (count === 0) {
    return "No transactions";
  }
  return count === 1 ? "1 transaction" : `${count} transactions`;
}

// The row's muted line: "Bank account · SGD · 12 transactions".
export function accountSummary(account: Pick<AccountView, "kind" | "currency" | "transactionCount">): string {
  return [ACCOUNT_KIND_LABELS[account.kind], account.currency, transactionCountText(account.transactionCount)].join(
    " · ",
  );
}

// A signed amount in the account's currency ("-SGD 1,200.00"); the minus sign carries the meaning, not
// colour. A code no longer in the list (only if the list shrinks) prints as the code and the digits.
export function accountMoney(amount: string, currency: string): string {
  return isSupportedCurrency(currency) ? formatMoney(amount, currency) : `${currency} ${amount}`;
}

export type AccountAction = "edit" | "archive" | "restore" | "delete";

// Whether transactions or transfers use the account (unit 2.5: its history includes transfers).
export function hasHistory(account: Pick<AccountView, "transactionCount" | "transferCount">): boolean {
  return account.transactionCount + account.transferCount > 0;
}

// What an account's page offers (a row's menu until the owner's UI change of 2026-11-29): Edit and
// Archive, plus Delete when no transaction or transfer uses it, for an active account; Restore and
// Delete, always, for an archived one (Questions E and E2; unit 2.5, F3).
export function accountActions(
  account: Pick<AccountView, "archived" | "transactionCount" | "transferCount">,
): AccountAction[] {
  if (account.archived) {
    return ["restore", "delete"];
  }
  return hasHistory(account) ? ["edit", "archive"] : ["edit", "archive", "delete"];
}

// What deleting with its history covers, in the delete dialog: "12 transactions and 3 transfers",
// each part only when its count isn't 0 (unit 2.5).
export function historyText(account: Pick<AccountView, "transactionCount" | "transferCount">): string {
  const parts: string[] = [];
  if (account.transactionCount > 0) {
    parts.push(transactionCountText(account.transactionCount).toLowerCase());
  }
  if (account.transferCount > 0) {
    parts.push(account.transferCount === 1 ? "1 transfer" : `${account.transferCount} transfers`);
  }
  return parts.join(" and ");
}

// The transaction and transfer forms' option text: "Cash · SGD", "Cash · SGD (archived)", or, for an
// edited entry's deleted account (unit 2.5, F1), "Cash · SGD (deleted)".
export function accountOptionLabel(
  account: Pick<AccountView, "name" | "currency" | "archived"> & { deleted?: boolean },
): string {
  const state = account.deleted ? " (deleted)" : account.archived ? " (archived)" : "";
  return `${account.name} · ${account.currency}${state}`;
}

// An account's name as an entry shows it: "Cash", or "Cash (deleted)" once it was deleted without its
// history (unit 2.5, F1).
export function entryAccountName(account: { name: string; deleted: boolean }): string {
  return account.deleted ? `${account.name} (deleted)` : account.name;
}
