import Link from "next/link";

import type { RuleView } from "@/lib/db/recurring-rules";

import { ruleAmount, ruleRowLabel, ruleStateText, ruleSummary } from "./recurring-text";

// One rule on the Recurring page (unit 4.1a): one link to its page, as a transaction row is. Left: the
// description and the muted "Every month on day 25 · Expense · Groceries · Cash" line. Right: the signed
// amount over "Next 25 Dec 2026", "Paused" or "Ended" (words carry the state, not colour). See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it shows.
export function RuleRow({ rule }: { rule: RuleView }) {
  return (
    <li>
      <Link
        href={`/transactions/recurring/${rule.id}`}
        aria-label={ruleRowLabel(rule)}
        className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset motion-reduce:transition-none md:px-6"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium text-ink">{rule.description}</span>
          <span className="truncate text-xs text-ink-muted">{ruleSummary(rule)}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="text-sm font-medium whitespace-nowrap text-ink tabular-nums">{ruleAmount(rule)}</span>
          <span className="text-xs whitespace-nowrap text-ink-muted tabular-nums">{ruleStateText(rule)}</span>
        </span>
      </Link>
    </li>
  );
}
