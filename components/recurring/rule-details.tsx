import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import type { AccountOption } from "@/components/transactions/entry-draft";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { getRule } from "@/lib/db/recurring-rules";
import { ruleIdSchema } from "@/lib/validation/recurring";

import { RuleDetailsView } from "./rule-details-view";

// A recurring rule's own page, header included (unit 4.1a): its description is the title, so the whole page
// is read at request time behind Suspense, with the breadcrumb up to Recurring in the skeleton. The Edit
// dialog's lists are read in parallel with the rule. A malformed, missing or other user's ID is a 404.

const PARENT = { title: "Recurring", href: "/transactions/recurring" };

async function RuleDetailsContent({ id }: { id: string }) {
  const user = await requireUser();
  const parsedId = ruleIdSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }
  const [rule, categories, allAccounts, { preferredCurrency }] = await Promise.all([
    getRule(user.userId, parsedId.data),
    listCategories(user.userId),
    listAccounts(user.userId),
    getProfile(user.userId),
  ]);
  if (!rule) {
    notFound();
  }
  // Active accounts, plus the rule's own if it is archived, so saving keeps it.
  const accounts: AccountOption[] = allAccounts.filter((account) => !account.archived || account.id === rule.account.id);
  return (
    <>
      <PageHeader title={rule.description} parent={PARENT} />
      <RuleDetailsView rule={rule} categories={categories} accounts={accounts} preferredCurrency={preferredCurrency} />
    </>
  );
}

export function RuleDetails({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<DetailSkeleton parent={PARENT} buttons={3} />}>
      {params.then(({ id }) => (
        <RuleDetailsContent id={id} />
      ))}
    </Suspense>
  );
}
