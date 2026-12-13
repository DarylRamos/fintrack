import Link from "next/link";

import { ACCOUNT_KIND_ICONS } from "@/lib/accounts/kinds";
import type { AccountView } from "@/lib/db/accounts";

import { accountMoney, accountSummary } from "./account-text";

// One account on the Accounts page (unit 2.4): the kind's icon tile, the name (with an "Archived" tag in
// the archived card), the muted "Bank account · SGD · 12 transactions" line and the balance. Since the
// owner's UI change of 2026-11-29 the whole row is one link to the account's own page, as a transaction
// row is, and the actions live there. The balance is in --text-primary with its minus sign, so no colour
// carries meaning. On hover the row takes the muted fill, and its tile and tag the card's. See context/feature-specs/phase-2/2.4-accounts.md, Pages and UI.

// The link's accessible name: "GCash, archived, E-wallet · PHP · 12 transactions, -₱250.00".
export function accountRowLabel(account: AccountView): string {
  return [account.name, account.archived ? "archived" : null, accountSummary(account), accountMoney(account.balance, account.currency)]
    .filter(Boolean)
    .join(", ");
}

export function AccountRow({ account }: { account: AccountView }) {
  const Icon = ACCOUNT_KIND_ICONS[account.kind];
  return (
    <li>
      <Link
        href={`/accounts/${account.id}`}
        aria-label={accountRowLabel(account)}
        className="group flex min-h-16 cursor-pointer items-center gap-3 px-4 py-3 transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset motion-reduce:transition-none md:px-6"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-fill text-ink transition-colors duration-200 group-hover:bg-surface motion-reduce:transition-none">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium text-ink">{account.name}</span>
            {account.archived ? (
              <span className="shrink-0 rounded-md bg-fill px-1.5 group-hover:bg-surface py-0.5 text-xs font-medium text-ink-muted">Archived</span>
            ) : null}
          </span>
          <span className="truncate text-xs text-ink-muted">{accountSummary(account)}</span>
        </span>
        <span className="shrink-0 text-right text-sm font-medium whitespace-nowrap text-ink tabular-nums">
          {accountMoney(account.balance, account.currency)}
        </span>
      </Link>
    </li>
  );
}
