import { Suspense, type ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { listAccounts } from "@/lib/db/accounts";
import { listCategories } from "@/lib/db/categories";
import { getProfile } from "@/lib/db/profiles";
import { listTagNames } from "@/lib/db/tags";
import type { CurrencyCode } from "@/lib/money/currencies";

import { TransactionForm } from "./transaction-form";

// The Add transaction page's card (unit 2.2; the edit page became the transaction's own page, with an
// Edit dialog, in the owner's UI change of 2026-11-29: transaction-details.tsx). The values are read at
// request time behind Suspense, so the page shell stays static. Since unit 2.3 the user's categories and
// tag names are read beside the other values, in parallel, and since unit 2.4 their accounts too. See
// context/feature-specs/2.2-transaction-create-edit-delete.md, 2.3-categories-and-tags.md and
// 2.4-accounts.md.

// Cache Components keep up to three visited routes mounted (hidden in React's <Activity>), with their
// state, so a form reopened through a link would show its earlier state: the values from before a save,
// or the last added transaction's draft (found by unit 2.3's browser test, a unit 2.2 bug). Each server
// render gives the form a fresh key, so a link or push visit starts from the server's values, while back
// and forward still restore a draft (Next's preserving-ui-state guide: "a draft id from the server").
function freshFormKey(): string {
  return crypto.randomUUID();
}

function FormCard({ children }: { children: ReactNode }) {
  // Capped at max-w-xl, as since unit 2.1 (the Account row and New account fit within it).
  return (
    <section className="rounded-xl border border-line bg-surface p-4 md:p-6">
      <div className="flex max-w-xl flex-col gap-6">{children}</div>
    </section>
  );
}

function FormSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-hidden="true">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-10" />
        <Skeleton className="h-11 w-full rounded-md sm:w-64" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Skeleton className="h-11 w-full rounded-md sm:w-72" />
          <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-32" />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-11 w-full rounded-md sm:w-72" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-10" />
        <Skeleton className="h-11 w-full rounded-md sm:w-56" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-11 w-full rounded-md sm:w-72" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-11 w-full rounded-md" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-10" />
        <Skeleton className="h-11 w-full rounded-md" />
        <Skeleton className="h-3 w-64 max-w-full" />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-36" />
        <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-20" />
      </div>
    </div>
  );
}

async function NewTransactionForm() {
  const user = await requireUser();
  const [{ preferredCurrency }, categories, tagSuggestions, allAccounts] = await Promise.all([
    getProfile(user.userId),
    listCategories(user.userId),
    listTagNames(user.userId),
    listAccounts(user.userId),
  ]);
  // A new transaction never lists archived accounts. With exactly one active account, it starts chosen
  // (unit 2.4); otherwise at "Choose an account", in the preferred currency until one is chosen.
  const accounts = allAccounts.filter((account) => !account.archived);
  const only = accounts.length === 1 ? accounts[0] : null;
  return (
    <TransactionForm
      key={freshFormKey()}
      mode="new"
      categories={categories}
      tagSuggestions={tagSuggestions}
      accounts={accounts}
      preferredCurrency={preferredCurrency}
      // The date is set in the browser after mount (its own "today", Question B). No category ("") and
      // no tags (unit 2.3).
      initial={{
        type: "expense",
        amount: "",
        currency: only ? (only.currency as CurrencyCode) : preferredCurrency,
        occurredOn: "",
        description: "",
        accountId: only?.id ?? "",
        categoryId: "",
        tags: [],
      }}
    />
  );
}

export function NewTransactionCard() {
  return (
    <FormCard>
      <Suspense fallback={<FormSkeleton />}>
        <NewTransactionForm />
      </Suspense>
    </FormCard>
  );
}
