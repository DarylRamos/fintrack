import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import { requireUser } from "@/lib/auth/session";
import { getAccount } from "@/lib/db/accounts";
import { getProfile } from "@/lib/db/profiles";
import { countAccountRules } from "@/lib/db/recurring-rules";
import { convertLatest } from "@/lib/fx/conversion";
import { getRateLookup } from "@/lib/fx/index";
import { accountIdSchema } from "@/lib/validation/account";

import { AccountDetailsView } from "./account-details-view";

// An account's own page, header included (owner's UI change of 2026-11-29): its name is the title, so
// the whole page is read at request time behind Suspense, with the breadcrumb up to Accounts in the
// skeleton. A malformed, missing or other user's ID is a 404 (code-standards.md), shown inside the app
// shell by app/(app)/not-found.tsx.

const PARENT = { title: "Accounts", href: "/accounts" };

async function AccountDetailsContent({ id }: { id: string }) {
  const user = await requireUser();
  const parsedId = accountIdSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }
  const [account, { preferredCurrency }, rules] = await Promise.all([
    getAccount(user.userId, parsedId.data),
    getProfile(user.userId),
    // Unit 4.1b: its recurring rules, for the page's line and the archive and delete dialogs.
    countAccountRules(user.userId, parsedId.data),
  ]);
  if (!account) {
    notFound();
  }
  // Unit 3.3: the balance in the preferred currency at the latest rate (nothing for the same currency).
  const converted = await convertLatest(getRateLookup(), account.balance, account.currency, preferredCurrency, new Date());
  return (
    <>
      <PageHeader title={account.name} parent={PARENT} />
      <AccountDetailsView account={account} preferredCurrency={preferredCurrency} converted={converted} rules={rules} />
    </>
  );
}

export function AccountDetails({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailSkeleton parent={PARENT} buttons={2} />}>
      {params.then(({ id }) => (
        <AccountDetailsContent id={id} />
      ))}
    </Suspense>
  );
}
