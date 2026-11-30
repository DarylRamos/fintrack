"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

import { canGoBackInApp } from "./navigation-history";

// The phone Back button on sub-pages (owner's UI change of 2026-12-01): it goes to the page the person
// came from when that is an app page of this tab, else to the page's parent (`fallbackHref`). Phones only;
// wider screens keep the breadcrumb. See context/ui-context.md → Back Button.
export function BackButton({ fallbackHref }: { fallbackHref: string }) {
  const router = useRouter();

  return (
    <button
      type="button"
      aria-label="Back"
      onClick={() => {
        if (canGoBackInApp()) {
          router.back();
        } else {
          router.push(fallbackHref);
        }
      }}
      className="-ml-3 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink transition-colors duration-200 hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none motion-reduce:transition-none md:hidden"
    >
      <ArrowLeft className="size-5" aria-hidden="true" />
    </button>
  );
}
