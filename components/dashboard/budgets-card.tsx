import { CircleAlert, type LucideIcon, PartyPopper, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { EMPTY_BUDGETS, leftOutText, money, monthLine, noBudgetsText } from "@/components/budgets/budget-text";
import { TotalBudget } from "@/components/budgets/total-budget";
import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { type Headline, MESSAGE_ROWS, type OverBudget, previousMonth } from "@/lib/budgets/insights";
import type { BudgetMonthOverview } from "@/lib/budgets/read";
import type { BudgetMonth } from "@/lib/budgets/usage";
import { historyHref } from "@/lib/history/params";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";
import { EMPTY_FILTERS } from "@/lib/validation/history";

import {
  BUDGETS_HEADING,
  GO_TO_BUDGETS,
  headlineText,
  insightTexts,
  moreNearingText,
  moreOverText,
  nearingText,
  transactionsLinkName,
  VIEW_ALL_BUDGETS,
} from "./budgets-message-text";
import { OutsideNote } from "./budgets-outside";

// The dashboard's Budgets card for a month (units 6.4 and 6.5), in the Breakdown beside Expenses (owner's change of
// 2026-12-30), so it is short: the headline (a congratulation, or where it went over), the month's total, up to three
// lines about budgets over or close to their limits, and the spending outside the budgets. Server-safe: no hooks or
// data access. The words carry every state; icons and bars are decorative. See
// context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, Revision 1.

const BUDGETS_PATH = "/budgets";

const HEADLINE_ICONS: Partial<Record<Headline["kind"], { Icon: LucideIcon; className: string }>> = {
  over: { Icon: CircleAlert, className: "text-error" },
  close: { Icon: TriangleAlert, className: "text-warning" },
  within: { Icon: PartyPopper, className: "text-success" },
};

// The card's frame, as the Breakdown's other cards: the title and period, "View all budgets", then the content.
export function BudgetsFrame({
  subtitle,
  href = BUDGETS_PATH,
  children,
}: {
  subtitle: string;
  // Null when the content has its own link to Budgets.
  href?: string | null;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby="breakdown-budgets"
      className="flex h-full min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id="breakdown-budgets" className="text-sm font-semibold text-ink">
            {BUDGETS_HEADING}
          </h3>
          <p className="text-xs text-ink-muted tabular-nums">{subtitle}</p>
        </div>
        {href === null ? null : (
          // 44px tall on phones, its text lined up with the card's edge.
          <Link
            href={href}
            className="-mx-2 -my-1.5 inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-xs font-medium text-ink underline-offset-4 transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none sm:min-h-8"
          >
            {VIEW_ALL_BUDGETS}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function NoBudgets({ subtitle, text }: { subtitle: string; text: string }) {
  return (
    <BudgetsFrame subtitle={subtitle} href={null}>
      <p className="text-sm text-ink-muted">{text}</p>
      <Link href={BUDGETS_PATH} className={cn(settingsOutlineButtonClass, "w-full sm:w-fit")}>
        {GO_TO_BUDGETS}
      </Link>
    </BudgetsFrame>
  );
}

export function BudgetsHeadline({ icon, children }: { icon?: { Icon: LucideIcon; className: string }; children: string }) {
  return (
    <div className="flex min-w-0 gap-2">
      {icon ? <icon.Icon className={cn("mt-0.5 size-4 shrink-0", icon.className)} aria-hidden="true" /> : null}
      <p className="min-w-0 text-sm font-semibold break-words text-ink">{children}</p>
    </div>
  );
}

function OverBudgetItem({ entry, month, currency }: { entry: OverBudget; month: BudgetMonth; currency: CurrencyCode }) {
  const { budget, usage } = entry.item;
  const name = budget.category.name;
  const facts = insightTexts(entry.insights, previousMonth(month).month, currency);
  // A budget's page is about this month, so a finished month's name opens its transactions.
  const href = month.finished
    ? historyHref({ ...EMPTY_FILTERS, type: "expense", categoryId: budget.category.id, from: month.from, to: month.to })
    : `/budgets/${budget.id}`;
  return (
    <li className="flex flex-col">
      <div className="flex items-center justify-between gap-x-4">
        <Link
          href={href}
          aria-label={month.finished ? transactionsLinkName(name, month) : undefined}
          className="inline-flex min-h-11 min-w-0 items-center rounded-sm text-sm font-medium break-words text-ink underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus sm:min-h-6"
        >
          {name}
        </Link>
        <span className="shrink-0 text-sm font-medium text-error tabular-nums">
          {money(usage.remaining.amount, currency)} over
        </span>
      </div>
      {facts.length > 0 ? <p className="text-xs text-ink-muted tabular-nums">{facts.join(" · ")}</p> : null}
    </li>
  );
}

export function BudgetsCard({
  message,
  total,
  outside,
  leftOut,
  month,
  anyBudgets,
  currency,
}: BudgetMonthOverview & {
  month: BudgetMonth;
  // Whether there is a budget in any month.
  anyBudgets: boolean;
  currency: CurrencyCode;
}) {
  const { headline } = message;
  const title = headlineText(headline, month);
  if (title === null) {
    return <NoBudgets subtitle={month.label} text={anyBudgets ? noBudgetsText(month.label) : EMPTY_BUDGETS} />;
  }
  const note = leftOutText(leftOut);
  // Three lines at most: the budgets over their limits first, then those close to them.
  const nearing = message.nearing.slice(0, MESSAGE_ROWS - message.over.length);
  const moreNearing = message.moreNearing + message.nearing.length - nearing.length;
  return (
    <BudgetsFrame subtitle={monthLine(month)} href={month.finished ? `${BUDGETS_PATH}?month=${month.month}` : BUDGETS_PATH}>
      <BudgetsHeadline icon={HEADLINE_ICONS[headline.kind]}>{title}</BudgetsHeadline>
      {total ? <TotalBudget total={total} currency={currency} /> : null}
      {message.over.length + message.nearing.length > 0 ? (
        <ul className="flex flex-col gap-2 border-t border-line pt-3">
          {message.over.map((entry) => (
            <OverBudgetItem key={entry.item.budget.id} entry={entry} month={month} currency={currency} />
          ))}
          {message.moreOver > 0 ? (
            <li className="text-xs text-ink-muted">{moreOverText(message.moreOver)}</li>
          ) : null}
          {nearing.map((budget) => (
            <li key={budget.item.budget.id} className="flex gap-2 text-xs text-ink tabular-nums">
              <TriangleAlert className="mt-px size-3.5 shrink-0 text-warning" aria-hidden="true" />
              <span className="min-w-0 break-words">{nearingText(budget, currency)}</span>
            </li>
          ))}
          {moreNearing > 0 ? <li className="text-xs text-ink-muted">{moreNearingText(moreNearing, nearing.length === 0)}</li> : null}
        </ul>
      ) : null}
      {outside ? <OutsideNote outside={outside} currency={currency} /> : null}
      {note ? <p className="text-xs text-ink-muted">{note}</p> : null}
    </BudgetsFrame>
  );
}
