import type { Metadata } from "next";

import { AccountDetails } from "@/components/accounts/account-details";

// The tab title stays generic: an account's name never goes into it.
export const metadata: Metadata = {
  title: "Account",
};

// One of the user's accounts, with its balance and details, Edit (a dialog), Archive or Restore, and
// Delete (owner's UI change of 2026-11-29). The ID is runtime data under Cache Components, so it is read
// inside the details' Suspense boundary.
export default function AccountPage({ params }: PageProps<"/accounts/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <AccountDetails params={params} />
    </div>
  );
}
