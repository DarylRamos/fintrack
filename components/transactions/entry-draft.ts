import type { AccountView } from "@/lib/db/accounts";
import type { TransactionType } from "@/lib/validation/transaction";

// An account a form's Account, From or To select offers: the active ones, plus an edited entry's own
// archived or deleted (unit 2.5, F1) account, so saving keeps it.
export type AccountOption = Pick<AccountView, "id" | "name" | "currency" | "archived"> & { deleted?: boolean };

// What the Add transaction dialog's tabs share (unit 2.5, Question A): switching between Expense or
// Income and Transfer carries the account (Account ↔ From), the amount and the date across. Every other
// field stays with its own form, which stays mounted (hidden) while another tab shows, so it comes back
// when its tab does. See context/feature-specs/phase-2/2.5-transfers.md, Add transaction dialog.

export interface EntryDraft {
  accountId: string;
  amount: string;
  occurredOn: string;
}

// What each form in the dialog lets the dialog do.
export interface EntryFormHandle {
  getDraft(): EntryDraft;
  setDraft(draft: EntryDraft): void;
  // An account made with New account in the other form joins this one's list too.
  addAccount(account: AccountOption): void;
}

export interface TransactionFormHandle extends EntryFormHandle {
  setType(type: TransactionType): void;
}

export function byAccountName(a: AccountOption, b: AccountOption): number {
  return a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

// The list with `account` added once, in name order.
export function withAccount(list: readonly AccountOption[], account: AccountOption): readonly AccountOption[] {
  return list.some((item) => item.id === account.id) ? list : [...list, account].sort(byAccountName);
}
