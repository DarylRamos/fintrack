"use client";

import { Archive, ArchiveRestore, ListFilter, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { setAccountArchived } from "@/app/(app)/accounts/actions";
import { FormAlert } from "@/components/auth/form-alert";
import { NO_RATE_AVAILABLE } from "@/components/money/conversion-text";
import { ConvertedAmount } from "@/components/money/converted-amount";
import { DetailCard, DetailItem, DetailList } from "@/components/details/detail-parts";
import { settingsDangerButtonClass, settingsOutlineButtonClass } from "@/components/settings/styles";
import { StatusToast, useStatusMessage } from "@/components/status/status-message";
import { ACCOUNT_KIND_ICONS, ACCOUNT_KIND_LABELS } from "@/lib/accounts/kinds";
import { EMPTY_FILTERS } from "@/lib/validation/history";
import { historyHref } from "@/lib/history/params";
import type { AccountView } from "@/lib/db/accounts";
import type { ConvertedFigure } from "@/lib/fx/conversion";
import { currencyName, isSupportedCurrency, type CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";

import { AccountFormDialog } from "./account-form-dialog";
import { accountActions, accountMoney, transactionCountText } from "./account-text";
import { DeleteAccountDialog } from "./delete-account-dialog";

// An account's own page (owner's UI change of 2026-11-29; the actions were a row menu in unit 2.4): a
// toolbar with the actions the account allows (status messages pop up in the lower right) (account-text.ts), then one card
// with the balance and the details. The name is the page's title. Edit opens the shared account dialog;
// Archive and Restore act at once. After either, the status and the refreshed page land together (one
// transition), and the buttons stay off until then. Delete asks first (typing the name for an archived
// account with transactions); then the action redirects to the list. An active account with
// transactions can't be deleted, which the page says. View transactions, first in the toolbar, opens the
// history filtered to this account (unit 2.6, Question G). Unit 3.3: under the balance, its value in the
// preferred currency at the latest rate, when the account is in another currency. See
// context/ui-context.md → Accounts.

const buttonWidth = "w-full sm:w-auto";

export const ARCHIVE_FIRST_HINT = "To delete this account, archive it first.";

export function AccountDetailsView({
  account,
  preferredCurrency,
  converted,
}: {
  account: AccountView;
  preferredCurrency: CurrencyCode;
  converted: ConvertedFigure;
}) {
  const router = useRouter();
  const { message, messageKey, show } = useStatusMessage();
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  const actions = accountActions(account);
  const Icon = ACCOUNT_KIND_ICONS[account.kind];

  function done(text: string) {
    setDialog(null);
    setError(null);
    startTransition(() => {
      show(text);
      setBusy(false);
      router.refresh();
    });
  }

  function open(next: "edit" | "delete") {
    show(null);
    setError(null);
    setDialog(next);
  }

  function setArchived(archive: boolean) {
    show(null);
    setError(null);
    setBusy(true);
    void setAccountArchived(account.id, archive).then(
      (result) => {
        if ("error" in result) {
          setError(result.error.message);
          startTransition(() => {
            setBusy(false);
            router.refresh();
          });
          return;
        }
        done(archive ? "Account archived." : "Account restored.");
      },
      () => {
        // The request itself failed (offline, for example).
        setBusy(false);
        setError("Couldn't save this account. Try again.");
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href={historyHref({ ...EMPTY_FILTERS, accountId: account.id })}
            className={cn(settingsOutlineButtonClass, buttonWidth)}
          >
            <ListFilter className="size-4" aria-hidden="true" />
            View transactions
          </Link>
          {actions.includes("edit") ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => open("edit")}
              className={cn(settingsOutlineButtonClass, buttonWidth)}
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </button>
          ) : null}
          {actions.includes("archive") ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setArchived(true)}
              className={cn(settingsOutlineButtonClass, buttonWidth)}
            >
              <Archive className="size-4" aria-hidden="true" />
              Archive
            </button>
          ) : null}
          {actions.includes("restore") ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setArchived(false)}
              className={cn(settingsOutlineButtonClass, buttonWidth)}
            >
              <ArchiveRestore className="size-4" aria-hidden="true" />
              Restore
            </button>
          ) : null}
          {actions.includes("delete") ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => open("delete")}
              className={cn(settingsDangerButtonClass, buttonWidth)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Delete
            </button>
          ) : null}
        </div>
      </div>
      <FormAlert message={error} />
      <DetailCard>
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-fill text-ink">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="flex items-center gap-2 text-xs text-ink-muted">
              Balance
              {account.archived ? (
                <span className="rounded-md bg-fill px-1.5 py-0.5 text-xs font-medium text-ink-muted">Archived</span>
              ) : null}
            </p>
            <p className="text-2xl font-semibold text-ink tabular-nums">
              {accountMoney(account.balance, account.currency)}
            </p>
            <ConvertedAmount
              figure={converted}
              currency={preferredCurrency}
              sign="balance"
              missingText={NO_RATE_AVAILABLE}
            />
          </div>
        </div>
        <DetailList>
          <DetailItem label="Kind">{ACCOUNT_KIND_LABELS[account.kind]}</DetailItem>
          <DetailItem label="Currency">
            {isSupportedCurrency(account.currency)
              ? `${account.currency} – ${currencyName(account.currency)}`
              : account.currency}
          </DetailItem>
          <DetailItem label="Opening balance">
            <span className="tabular-nums">{accountMoney(account.openingBalance, account.currency)}</span>
          </DetailItem>
          <DetailItem label="Transactions">{transactionCountText(account.transactionCount)}</DetailItem>
        </DetailList>
        {!account.archived && !actions.includes("delete") ? (
          <p className="border-t border-line pt-4 text-xs text-ink-muted">{ARCHIVE_FIRST_HINT}</p>
        ) : null}
      </DetailCard>
      <AccountFormDialog
        open={dialog === "edit"}
        onOpenChange={(next) => {
          if (!next) {
            setDialog(null);
          }
        }}
        account={account}
        preferredCurrency={preferredCurrency}
        onSaved={() => done("Changes saved.")}
      />
      <DeleteAccountDialog
        open={dialog === "delete"}
        account={account}
        onOpenChange={(next) => {
          if (!next) {
            setDialog(null);
          }
        }}
      />
    </div>
  );
}
