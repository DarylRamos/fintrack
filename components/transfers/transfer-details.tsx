import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import type { AccountOption } from "@/components/transactions/entry-draft";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { listAttachments } from "@/lib/db/attachments";
import { getProfile } from "@/lib/db/profiles";
import { getTransfer, type TransferView } from "@/lib/db/transfers";
import { transferIdSchema } from "@/lib/validation/transfer";

import { TransferDetailsView } from "./transfer-details-view";

// A transfer's own page (unit 2.5), header included, read at request time behind Suspense with the
// breadcrumb up to Transactions in the skeleton. The title is "Transfer": account names and notes never
// go into it. The Edit dialog's accounts are read in parallel with the transfer. A malformed, missing or
// other user's ID is a 404 (code-standards.md), shown inside the app shell by app/(app)/not-found.tsx.

const PARENT = { title: "Transactions", href: "/transactions" };

// Active accounts, plus the transfer's own archived ones and deleted ones (left out of listAccounts), so
// saving keeps them (2.4: archiving is a display rule).
function editAccounts(all: AccountOption[], transfer: TransferView): AccountOption[] {
  const inUse = [transfer.sent, transfer.received];
  const accounts = all.filter((account) => !account.archived || inUse.some((side) => side.account?.id === account.id));
  for (const side of inUse) {
    if (side.account?.deleted) {
      accounts.push({ ...side.account, currency: side.currency });
    }
  }
  return accounts;
}

async function TransferDetailsContent({ id }: { id: string }) {
  const user = await requireUser();
  const parsedId = transferIdSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }
  const [transfer, allAccounts, { preferredCurrency }, receipts] = await Promise.all([
    getTransfer(user.userId, parsedId.data),
    listAccounts(user.userId),
    getProfile(user.userId),
    // Unit 2.7: its receipts (none for a missing or another user's transfer).
    listAttachments(user.userId, { kind: "transfer", id: parsedId.data }),
  ]);
  if (!transfer) {
    notFound();
  }
  return (
    <>
      <PageHeader title="Transfer" parent={PARENT} />
      <TransferDetailsView
        transfer={transfer}
        accounts={editAccounts(allAccounts, transfer)}
        preferredCurrency={preferredCurrency}
        receipts={receipts}
      />
    </>
  );
}

export function TransferDetails({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailSkeleton parent={PARENT} buttons={2} />}>
      {params.then(({ id }) => (
        <TransferDetailsContent id={id} />
      ))}
    </Suspense>
  );
}
