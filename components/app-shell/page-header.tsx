import Link from "next/link";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

import { cn } from "@/lib/utils";

import { BackButton } from "./back-button";
import { HEADER_ROOM } from "./header-room";

// The account area (the bell and the avatar) isn't part of the header: the app layout renders it
// once, so it stays mounted across navigations. From `md` it sits at the top right of #main, and HEADER_ROOM
// keeps the title clear of it; on phones it sits in the top bar (owner's UI change of 2026-12-01), so the title
// has the full width.
//
// The breadcrumb shows from `md` only; phones show just the title (owner's UI change of 2026-12-01).
// `parent` makes the page a sub-page, such as "Home / Transactions / <description>" (unit 2.2). On phones a
// sub-page shows a Back button before its title; `parent.href` is where Back goes when there is no earlier app page in this tab. Every page
// reached from inside another page (not from the navigation) passes `parent`. See
// context/ui-context.md → Back Button.
export function PageHeader({ title, parent }: { title: string; parent?: { title: string; href: string } }) {
  return (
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
            {parent ? (
              <>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link href={parent.href}>{parent.title}</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
              </>
            ) : null}
            <BreadcrumbItem>
              <BreadcrumbPage className="font-medium text-ink">{title}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex min-w-0 items-center gap-1">
          {parent ? <BackButton fallbackHref={parent.href} /> : null}
          <h1 className="min-w-0 text-xl font-semibold wrap-break-word text-ink md:text-2xl">{title}</h1>
        </div>
      </div>
    </header>
  );
}
