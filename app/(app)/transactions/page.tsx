import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { TransactionList } from "@/components/transactions/transaction-list";

export const metadata: Metadata = {
  title: "Transactions",
};

// The user's transaction history with its filters (unit 2.6; the most recent transactions since unit
// 2.2), with Add transaction. The search parameters are passed on as a promise and read inside the list's
// Suspense, so the page shell stays static (Cache Components). See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md.
export default function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Transactions" />
      <TransactionList searchParams={searchParams} />
    </div>
  );
}
