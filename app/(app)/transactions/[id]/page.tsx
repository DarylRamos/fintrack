import type { Metadata } from "next";

import { TransactionDetails } from "@/components/transactions/transaction-details";

// The tab title stays generic: a transaction's description never goes into it.
export const metadata: Metadata = {
  title: "Transaction",
};

// One of the user's transactions, with Edit (a dialog) and Delete (owner's UI change of 2026-11-29; it
// replaces unit 2.2's edit page, whose address now redirects here: next.config.ts). The ID is runtime
// data under Cache Components, so it is read inside the details' Suspense boundary.
export default function TransactionPage({ params }: PageProps<"/transactions/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <TransactionDetails params={params} />
    </div>
  );
}
