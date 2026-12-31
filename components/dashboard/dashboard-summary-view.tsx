import { ArrowDownLeft, ArrowUpRight, PiggyBank, TrendingUp, type LucideIcon } from "lucide-react";
import Link from "next/link";

import {
  monthBounds,
  monthOptions,
  PERIOD_KIND_LABELS,
  PERIOD_KINDS,
  periodName,
  periodRangeLabel,
  tabHref,
  yearOptions,
  type DashboardPeriod,
  type DateSpan,
} from "@/lib/dashboard/period";
import type { DashboardSummary, SummaryFigure } from "@/lib/dashboard/summary";
import { historyHref } from "@/lib/history/params";
import { cn } from "@/lib/utils";
import { EMPTY_FILTERS, type HistoryType } from "@/lib/validation/history";

import { cardLinkName, figureText, NO_INVESTMENTS, summaryNote } from "./dashboard-text";
import { MonthYearSelect, YearSelect } from "./period-select";

// The dashboard's summary (unit 5.1): the period picker (revision 1: Month, Year and All time tabs as links;
// below them the Month tab's month and year dropdowns or the Year tab's year dropdown, with the dates beside;
// the period is in the address), then four cards, Income, Expenses, Savings and Investments ("No investments yet"
// until Phase 9, Question C), then the rate line or the empty sentence. The cards are a definition list; each
// money card's figure is a link stretched over the whole card to the Transactions page for the same dates and
// type (Question E). Icons are decorative and never colour-coded. No hooks or data access. See
// context/ui-context.md → Dashboard.

export interface DashboardSummaryViewProps {
  period: DashboardPeriod;
  // Null only for All time with nothing recorded up to today.
  range: DateSpan | null;
  summary: DashboardSummary;
  // "Today" in the app's time zone, and the earliest entry's date (or null), for the tabs and dropdowns.
  today: string;
  earliest: string | null;
}

const cardClass = "relative flex flex-col gap-2 rounded-lg border border-line bg-surface px-4 py-3 md:px-6 md:py-4";
const tileClass = "flex size-8 shrink-0 items-center justify-center rounded-lg bg-fill text-ink-muted";

function PeriodTabs({ period, today }: { period: DashboardPeriod; today: string }) {
  return (
    <nav aria-label="Period">
      <ul className="grid h-11 w-full grid-cols-3 gap-1 rounded-md bg-fill p-1 sm:h-9 sm:w-72">
        {PERIOD_KINDS.map((kind) => {
          const current = kind === period.kind;
          return (
            <li key={kind} className="flex">
              <Link
                href={tabHref(kind, today)}
                aria-current={current ? "true" : undefined}
                className={cn(
                  "flex w-full items-center justify-center rounded-sm text-sm font-medium transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-fill motion-reduce:transition-none",
                  current ? "bg-action text-on-action" : "text-ink hover:bg-surface",
                )}
              >
                {PERIOD_KIND_LABELS[kind]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// Under the tabs: the Month tab's month and year dropdowns, or the Year tab's year dropdown; All time has none.
function PeriodDropdowns({ period, today, earliest }: { period: DashboardPeriod; today: string; earliest: string | null }) {
  if (period.kind === "month") {
    const { from, to } = monthBounds(today, earliest);
    return (
      <MonthYearSelect
        monthOptions={monthOptions(Number(period.month.slice(0, 4)), today, earliest)}
        yearOptions={yearOptions(today, earliest)}
        value={period.month}
        first={from}
        last={to}
      />
    );
  }
  if (period.kind === "year") {
    return <YearSelect options={yearOptions(today, earliest)} value={String(period.year)} />;
  }
  return null;
}

function CardLabel({ label, icon: Icon, linked }: { label: string; icon: LucideIcon; linked: boolean }) {
  return (
    <dt className="flex items-center justify-between gap-3 text-xs text-ink-muted">
      {label}
      <span className={cn(tileClass, linked && "transition-colors duration-200 group-hover:bg-surface motion-reduce:transition-none")} aria-hidden="true">
        <Icon className="h-4 w-4" />
      </span>
    </dt>
  );
}

// A muted sentence where a figure would be, aligned with the other cards' figures (text-2xl's 32px line).
const mutedValueClass = "flex min-h-8 items-end text-sm text-ink-muted";

function MoneyCard({
  label,
  icon,
  figure,
  href,
  period,
  today,
  currency,
}: {
  label: string;
  icon: LucideIcon;
  figure: SummaryFigure;
  href: string;
  period: DashboardPeriod;
  today: string;
  currency: DashboardSummary["currency"];
}) {
  const text = figureText(figure, currency);
  return (
    <div
      className={cn(
        cardClass,
        "group transition-colors duration-200 has-[a:hover]:bg-fill has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-focus motion-reduce:transition-none",
      )}
    >
      <CardLabel label={label} icon={icon} linked />
      <dd className={figure.kind === "amount" ? "text-2xl font-semibold whitespace-nowrap lg:text-xl xl:text-2xl text-ink tabular-nums" : mutedValueClass}>
        <Link
          href={href}
          aria-label={cardLinkName(label, period, today, text)}
          className="outline-none after:absolute after:inset-0 after:rounded-lg after:content-['']"
        >
          {text}
        </Link>
      </dd>
    </div>
  );
}

// All time with nothing recorded links to the whole history.
function transactionsHref(range: DateSpan | null, type: HistoryType | null): string {
  return historyHref({ ...EMPTY_FILTERS, from: range?.from ?? null, to: range?.to ?? null, type });
}

export function DashboardSummaryView({ period, range, summary, today, earliest }: DashboardSummaryViewProps) {
  const note = summaryNote(summary, period, today);
  const { currency } = summary;
  return (
    <section aria-labelledby="dashboard-summary-heading" className="flex flex-col gap-3">
      <h2 id="dashboard-summary-heading" className="sr-only">
        Summary for {periodName(period)}
      </h2>
      <div className="flex flex-col gap-2">
        <PeriodTabs period={period} today={today} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PeriodDropdowns period={period} today={today} earliest={earliest} />
          {range === null ? null : <p className="text-xs text-ink-muted tabular-nums">{periodRangeLabel(range)}</p>}
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MoneyCard
          label="Income"
          icon={ArrowDownLeft}
          figure={summary.income}
          href={transactionsHref(range, "income")}
          period={period}
          today={today}
          currency={currency}
        />
        <MoneyCard
          label="Expenses"
          icon={ArrowUpRight}
          figure={summary.expenses}
          href={transactionsHref(range, "expense")}
          period={period}
          today={today}
          currency={currency}
        />
        <MoneyCard
          label="Savings"
          icon={PiggyBank}
          figure={summary.savings}
          href={transactionsHref(range, null)}
          period={period}
          today={today}
          currency={currency}
        />
        <div className={cardClass}>
          <CardLabel label="Investments" icon={TrendingUp} linked={false} />
          <dd className={mutedValueClass}>{NO_INVESTMENTS}</dd>
        </div>
      </dl>
      {note === null ? null : <p className="text-xs text-ink-muted">{note}</p>}
    </section>
  );
}
