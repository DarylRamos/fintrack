import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { listTagNames } from "@/lib/db/tags";
import { getTransaction } from "@/lib/db/transactions";
import { transactionIdSchema } from "@/lib/validation/transaction";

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
  const [transaction, categories, tagSuggestions, allAccounts, { preferredCurrency }] = await Promise.all([
    getTransaction(user.userId, parsedId.data),
    listCategories(user.userId),
    listTagNames(user.userId),
    listAccounts(user.userId),
    getProfile(user.userId),
  ]);
  if (!transaction) {
    notFound();
  }
  // Active accounts, plus the transaction's own if it is archived, so saving keeps it (unit 2.4).
  const accounts = allAccounts.filter((account) => !account.archived || account.id === transaction.account.id);
  return (
    <>
      <PageHeader title={transaction.description} parent={PARENT} />
      <TransactionDetailsView
        transaction={transaction}
        categories={categories}
        tagSuggestions={tagSuggestions}
        accounts={accounts}
        preferredCurrency={preferredCurrency}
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
