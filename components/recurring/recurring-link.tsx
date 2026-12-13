import { Repeat } from "lucide-react";
import Link from "next/link";

import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { cn } from "@/lib/utils";

// The Transactions page's Recurring button (unit 4.1a): an outline link to the Recurring page, beside Add
// transaction from `sm` (before it) and under it on phones. No change to the navigation (Question G).
export function RecurringLink() {
  return (
    <Link
      href="/transactions/recurring"
      className={cn(settingsOutlineButtonClass, "order-last w-full sm:order-first sm:w-auto")}
    >
      <Repeat className="size-4" aria-hidden="true" />
      Recurring
    </Link>
  );
}
