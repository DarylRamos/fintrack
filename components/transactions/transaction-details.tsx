import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { listAttachments } from "@/lib/db/attachments";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { listTagNames } from "@/lib/db/tags";
import { getRuleLink, getTransaction } from "@/lib/db/transactions";
import { convertOnDate } from "@/lib/fx/conversion";
import { getRateLookup } from "@/lib/fx/index";
import { transactionIdSchema } from "@/lib/validation/transaction";

import type { AccountOption } from "./entry-draft";
import { TransactionDetailsView } from "./transaction-details-view";

// A transaction's own page, header included (owner's UI change of 2026-11-29): its description is the
// title, so the whole page is read at request time behind Suspense, with the breadcrumb up to
// Transactions in the skeleton. The Edit dialog's lists are read in parallel with the transaction. A
// malformed, missing or other user's ID is a 404 (code-standards.md), shown inside the app shell by
// app/(app)/not-found.tsx.

const PARENT = { title: "Transactions", href: "/transactions" };

async function TransactionDetailsContent({ id }: { id: string }) {
  const user = await requireUser();
  const parsedId = transactionIdSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }
  const [transaction, categories, tagSuggestions, allAccounts, { preferredCurrency }, receipts, ruleLink] = await Promise.all([
    getTransaction(user.userId, parsedId.data),
    listCategories(user.userId),
    listTagNames(user.userId),
    listAccounts(user.userId),
    getProfile(user.userId),
    // Unit 2.7: its receipts (none for a fee, or a missing or another user's transaction).
    listAttachments(user.userId, { kind: "transaction", id: parsedId.data }),
    // Unit 4.1b: the recurring rule that added it, if any.
    getRuleLink(user.userId, parsedId.data),
  ]);
  if (!transaction) {
    notFound();
  }
  // Unit 3.3: the amount in the preferred currency at the rate for the transaction's own date (nothing for
  // the same currency). Read once the transaction's currency and date are known.
  const converted = await convertOnDate(
    getRateLookup(),
    transaction.amount,
    transaction.currency,
    transaction.occurredOn,
    preferredCurrency,
    new Date(),
  );
  // Active accounts, plus the transaction's own if it is archived (unit 2.4) or deleted (unit 2.5, F1;
  // left out of listAccounts), so saving keeps it.
  const accounts: AccountOption[] = allAccounts.filter(
    (account) => !account.archived || account.id === transaction.account.id,
  );
  if (transaction.account.deleted) {
    accounts.push({ ...transaction.account, currency: transaction.currency });
  }
  return (
    <>
      <PageHeader title={transaction.description} parent={PARENT} />
      <TransactionDetailsView
        transaction={transaction}
        categories={categories}
        tagSuggestions={tagSuggestions}
        accounts={accounts}
        preferredCurrency={preferredCurrency}
        receipts={receipts}
        converted={converted}
        ruleLink={ruleLink}
      />
    </>
  );
}

export function TransactionDetails({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailSkeleton parent={PARENT} buttons={2} />}>
      {params.then(({ id }) => (
        <TransactionDetailsContent id={id} />
      ))}
    </Suspense>
  );
}
