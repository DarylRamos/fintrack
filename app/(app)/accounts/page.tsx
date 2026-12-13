import type { Metadata } from "next";

import { AccountList } from "@/components/accounts/account-list";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = {
  title: "Accounts",
};

// The user's accounts and their balances, with add, edit, archive, restore and delete (unit 2.4). See
// context/feature-specs/phase-2/2.4-accounts.md.
export default function AccountsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Accounts" />
      <AccountList />
    </div>
  );
}
