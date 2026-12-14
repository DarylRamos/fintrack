import type { Metadata } from "next";

import { TransferDetails } from "@/components/transfers/transfer-details";

// The tab title stays generic: account names and notes never go into it.
export const metadata: Metadata = {
  title: "Transfer",
};

// One of the user's transfers (unit 2.5), with Edit (a dialog) and Delete. It lives under /transactions,
// so the sidebar keeps Transactions active and the phone Back button needs no change. The static
// `transfers` segment wins over `[id]`; /transactions/transfers alone answers 404. The ID is runtime data
// under Cache Components, so it is read inside the details' Suspense boundary. See
// context/feature-specs/phase-2/2.5-transfers.md, Transfer page.
export default function TransferPage({ params }: PageProps<"/transactions/transfers/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <TransferDetails params={params} />
    </div>
  );
}
