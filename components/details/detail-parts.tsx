import Link from "next/link";
import type { ReactNode } from "react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { BackButton } from "@/components/app-shell/back-button";
import { HEADER_ROOM } from "@/components/app-shell/header-room";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// The parts shared by an account's and a transaction's own page (owner's UI change of 2026-11-29): the
// details as a definition list, two columns from `sm`, and the loading skeleton, which keeps the
// header's, the toolbar's and the card's height while the page reads its data (with the phone Back
// button already working, since 2026-12-01). No hooks or data access here.

export function DetailList({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">{children}</dl>;
}

export function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="text-sm break-words text-ink">{children}</dd>
    </div>
  );
}

// The card that holds the headline figure and the details.
export function DetailCard({ children }: { children: ReactNode }) {
  return <section className="flex flex-col gap-6 rounded-lg border border-line bg-surface p-4 md:p-6">{children}</section>;
}

// While the page reads its data: the breadcrumb up to the list (known before the data), then
// placeholders. Mirrors PageHeader's layout.
export function DetailSkeleton({ parent, buttons }: { parent: { title: string; href: string }; buttons: number }) {
  return (
    <>
      <header className={cn("flex items-start", HEADER_ROOM)}>
        <div className="flex min-w-0 flex-col gap-1">
          <Breadcrumb className="hidden md:block">
            <BreadcrumbList className="text-xs text-ink-muted">
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href="/dashboard">Home</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink asChild>
                  <Link href={parent.href}>{parent.title}</Link>
                </BreadcrumbLink>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="flex min-w-0 items-center gap-1">
            <BackButton fallbackHref={parent.href} />
            <Skeleton className="h-7 w-48 max-w-full md:h-8" />
          </div>
        </div>
      </header>
      <div className="flex flex-col gap-4" aria-hidden="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
          {Array.from({ length: buttons }, (_, index) => (
            <Skeleton key={index} className="h-11 w-full rounded-lg sm:h-9 sm:w-24" />
          ))}
        </div>
        <div className="flex flex-col gap-6 rounded-lg border border-line bg-surface p-4 md:p-6">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-8 w-40" />
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="flex flex-col gap-1.5">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-4 w-32" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
