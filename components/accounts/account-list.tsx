import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { getProfile } from "@/lib/db/profiles";

import { AccountsView } from "./accounts-view";

// The Accounts page's content (unit 2.4), read at request time behind Suspense so the page shell stays
// static; the skeleton keeps the toolbar's and three rows' height. See
// context/feature-specs/2.4-accounts.md, Pages and UI.
async function Accounts() {
  const user = await requireUser();
  const [accounts, { preferredCurrency }] = await Promise.all([listAccounts(user.userId), getProfile(user.userId)]);
  return <AccountsView accounts={accounts} preferredCurrency={preferredCurrency} />;
}

function AccountListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="flex sm:justify-end">
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-36" />
      </div>
      <div className="divide-y divide-line rounded-xl border border-line bg-surface">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex min-h-16 items-center gap-3 px-4 py-3 md:px-6">
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-32 max-w-full" />
              <Skeleton className="h-3 w-44 max-w-full" />
            </div>
            <Skeleton className="h-4 w-20" />
            <Skeleton className="size-9 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function AccountList() {
  return (
    <Suspense fallback={<AccountListSkeleton />}>
      <Accounts />
    </Suspense>
  );
}
