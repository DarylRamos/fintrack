"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { settingsPrimaryButtonClass } from "@/components/settings/styles";
import { StatusToast, useDoneParam, useStatusMessage } from "@/components/status/status-message";
import type { AccountView } from "@/lib/db/accounts";
import type { BalanceTotal } from "@/lib/fx/conversion";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import { AccountFormDialog } from "./account-form-dialog";
import { AccountRow } from "./account-row";
import { AccountsTotal } from "./accounts-total";

// The Accounts page's content (unit 2.4): a toolbar with Add account (status messages pop up in the lower right), one card of
// active accounts, and an "Archived" card when some exist. Each row links to the account's own page,
// which holds Edit, Archive, Restore and Delete (owner's UI change of 2026-11-29). After adding it calls
// `router.refresh()`, which re-reads the list on the server while this component keeps its state (the
// actions don't refresh, Server Actions); the status and the refreshed list are one transition, so the
// message appears with the new row. Deleting on an account's page redirects here with `?done=`. Unit 3.3:
// above the list, the active accounts' total in the preferred currency, with the rate date. See context/feature-specs/phase-2/2.4-accounts.md,
// Pages and UI. Messages show as the lower-right pop-up (owner's UI change of 2026-11-30).

export const ACCOUNT_DONE_MESSAGES: Readonly<Record<string, string>> = {
  deleted: "Account deleted.",
  "deleted-all": "Account and its transactions deleted.",
};

const addButtonClass = cn(settingsPrimaryButtonClass, "w-full sm:w-auto");

function AddAccountButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={addButtonClass}>
      <Plus className="size-4" aria-hidden="true" />
      Add account
    </button>
  );
}

export function AccountsView({
  accounts,
  preferredCurrency,
  total,
}: {
  accounts: readonly AccountView[];
  preferredCurrency: CurrencyCode;
  // The active accounts' total (unit 3.3); null with no active account.
  total: BalanceTotal | null;
}) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  useDoneParam(ACCOUNT_DONE_MESSAGES, show);
  const [adding, setAdding] = useState(false);
  const [, startTransition] = useTransition();

  const active = accounts.filter((account) => !account.archived);
  const archived = accounts.filter((account) => account.archived);

  function openAdd() {
    show(null);
    setAdding(true);
  }

  const dialog = (
    <AccountFormDialog
      open={adding}
      onOpenChange={setAdding}
      account={null}
      preferredCurrency={preferredCurrency}
      onSaved={() => {
        setAdding(false);
        startTransition(() => {
          show("Account added.");
          router.refresh();
        });
      }}
    />
  );

  if (accounts.length === 0) {
    return (
      <div className="flex flex-col">
        <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
        <section className="flex flex-col items-start gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
          <p className="text-sm text-ink">No accounts yet. Add the cash, cards and bank accounts you pay with.</p>
          <AddAccountButton onClick={openAdd} />
        </section>
        {dialog}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
        <AddAccountButton onClick={openAdd} />
      </div>
      {total !== null && active.length > 0 ? <AccountsTotal total={total} /> : null}
      {active.length > 0 ? (
        <section aria-labelledby="active-accounts-heading" className="overflow-hidden rounded-lg border border-line bg-surface">
          <h2 id="active-accounts-heading" className="sr-only">
            Your accounts
          </h2>
          <ul className="divide-y divide-line">
            {active.map((account) => (
              <AccountRow key={account.id} account={account} />
            ))}
          </ul>
        </section>
      ) : null}
      {archived.length > 0 ? (
        <section aria-labelledby="archived-accounts-heading" className="flex flex-col gap-3 pt-2">
          <h2 id="archived-accounts-heading" className="text-base font-semibold text-ink">
            Archived
          </h2>
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            <ul className="divide-y divide-line">
              {archived.map((account) => (
                <AccountRow key={account.id} account={account} />
              ))}
            </ul>
          </div>
        </section>
      ) : null}
      {dialog}
    </div>
  );
}
