import { ACCOUNT_KIND_LABELS } from "@/lib/accounts/kinds";
import type { AccountView } from "@/lib/db/accounts";
import { isSupportedCurrency } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// The Accounts page's wording (unit 2.4), kept apart from the components so it is unit-tested directly.
// No hooks or data access. See context/feature-specs/2.4-accounts.md, Pages and UI.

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

// What an account's page offers (a row's menu until the owner's UI change of 2026-11-29): Edit and
// Archive, plus Delete when no transaction uses it, for an active account; Restore and Delete, always,
// for an archived one (Questions E and E2).
export function accountActions(account: Pick<AccountView, "archived" | "transactionCount">): AccountAction[] {
  if (account.archived) {
    return ["restore", "delete"];
  }
  return account.transactionCount === 0 ? ["edit", "archive", "delete"] : ["edit", "archive"];
}

// The transaction form's option text: "Cash · SGD", or "Cash · SGD (archived)".
export function accountOptionLabel(account: Pick<AccountView, "name" | "currency" | "archived">): string {
  return `${account.name} · ${account.currency}${account.archived ? " (archived)" : ""}`;
}
