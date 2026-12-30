import { ChevronRight, CircleAlert, PartyPopper } from "lucide-react";
import Link from "next/link";

import { leftOutText, money } from "@/components/budgets/budget-text";
import { TotalBudget } from "@/components/budgets/total-budget";
import { type BudgetPeriod, type PeriodChart, periodVerdict } from "@/lib/budgets/year";
import { DASHBOARD_PATH } from "@/lib/dashboard/period";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoneyCompact } from "@/lib/money/format";
import { cn } from "@/lib/utils";

import { BudgetsFrame, BudgetsHeadline, NoBudgets } from "./budgets-card";
import { BudgetsChart } from "./budgets-chart";
import { OutsideNote } from "./budgets-outside";
import {
  CHART_LABELS,
  chartSummary,
  chartTitle,
  noBudgetsInPeriod,
  NOT_IN_A_BUDGET,
  pointAxisLabel,
  pointName,
  resultText,
  verdictNotes,
  verdictText,
} from "./budgets-year-text";
import { SHOW_TABLE } from "./trend-text";

// The dashboard's Budgets card for a year or All time (unit 6.5; shortened on 2026-12-30 to sit beside Expenses): how
// many months stayed within budget, the total of their budgets, a chart with a bar per month (or year), its table (each
// row a link to that month or year), and the spending outside the budgets. Server-safe but for the chart. See
// context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, The dashboard and Revision 1.

const headCell = "h-8 px-3 text-xs font-medium whitespace-nowrap text-ink-muted";
const bodyCell = "h-11 px-3 whitespace-nowrap text-ink tabular-nums sm:h-9";
const rowLinkClass =
  "inline-flex min-h-11 items-center rounded-sm font-medium text-ink underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus sm:min-h-6";

function ChartTable({ chart, currency }: { chart: PeriodChart; currency: string }) {
  const rows = chart.points.filter((point) => point.state !== "ahead").reverse();
  const figure = (amount: string | null) => (amount === null ? "–" : money(amount, currency));
  return (
    // It scrolls inside its own box if it must, never the page.
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{chartTitle(chart.unit)}</caption>
        <thead>
          <tr>
            <th scope="col" className={cn(headCell, "pl-2 text-left")}>
              {chart.unit === "month" ? "Month" : "Year"}
            </th>
            <th scope="col" className={cn(headCell, "border-l border-line text-left")}>
              Result
            </th>
            <th scope="col" className={cn(headCell, "border-l border-line text-right")}>
              {CHART_LABELS.spent}
            </th>
            <th scope="col" className={cn(headCell, "border-l border-line text-right")}>
              {CHART_LABELS.limit}
            </th>
            <th scope="col" className={cn(headCell, "border-l border-line pr-2 text-right")}>
              {NOT_IN_A_BUDGET}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((point) => (
            <tr key={point.key} className="border-t border-line">
              <th scope="row" className={cn(bodyCell, "pl-2 text-left font-normal")}>
                <Link href={`${DASHBOARD_PATH}?${chart.unit}=${point.key}`} className={rowLinkClass}>
                  {pointName(point.key)}
                </Link>
              </th>
              <td className={cn(bodyCell, "border-l border-line")}>{resultText(point, chart.unit)}</td>
              <td className={cn(bodyCell, "border-l border-line text-right")}>{figure(point.spent)}</td>
              <td className={cn(bodyCell, "border-l border-line text-right")}>{figure(point.limit)}</td>
              <td className={cn(bodyCell, "border-l border-line pr-2 text-right")}>{figure(point.outside)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BudgetsYearCard({
  period,
  chart,
  year,
  currency,
}: {
  period: BudgetPeriod;
  chart: PeriodChart;
  // "2026", or null for All time.
  year: string | null;
  currency: CurrencyCode;
}) {
  const name = year ?? "All time";
  if (period.months.length === 0) {
    return <NoBudgets subtitle={name} text={noBudgetsInPeriod(year)} />;
  }
  const verdict = periodVerdict(period.months);
  const note = leftOutText(period.leftOut);
  const celebrates = verdict.judged > 0 && verdict.within === verdict.judged;
  const icon = celebrates
    ? { Icon: PartyPopper, className: "text-success" }
    : verdict.over > 0
      ? { Icon: CircleAlert, className: "text-error" }
      : undefined;
  const notes = verdictNotes(verdict);
  return (
    <BudgetsFrame subtitle={name}>
      <div className="flex flex-col gap-1">
        <BudgetsHeadline icon={icon}>{verdictText(verdict)}</BudgetsHeadline>
        {notes.length > 0 ? <p className="text-xs text-ink-muted">{notes.join(" ")}</p> : null}
      </div>
      {period.total ? <TotalBudget total={{ usage: period.total, overCount: 0 }} currency={currency} /> : null}
      <div className="flex flex-col gap-1 border-t border-line pt-4">
        <BudgetsChart
          points={chart.points.map((point) => ({
            key: point.key,
            axisLabel: pointAxisLabel(point.key),
            tooltipLabel: pointName(point.key),
            spentText: point.spent === null ? null : money(point.spent, currency),
            limitText: point.limit === null ? null : money(point.limit, currency),
            resultText: resultText(point, chart.unit),
            over: point.state === "over",
            spent: point.spentValue,
            limit: point.limitValue,
          }))}
          ticks={chart.ticks.map((tick) => ({ value: tick.value, label: formatMoneyCompact(tick.amount, currency) }))}
          summary={chartSummary(chart, name)}
          labels={CHART_LABELS}
        />
        <details className="group flex flex-col gap-2">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-sm text-sm font-medium text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus sm:min-h-9 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="h-4 w-4 text-ink-muted transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none"
              aria-hidden="true"
            />
            {SHOW_TABLE}
          </summary>
          <ChartTable chart={chart} currency={currency} />
        </details>
      </div>
      {period.outside ? <OutsideNote outside={period.outside} currency={currency} /> : null}
      {note ? <p className="text-xs text-ink-muted">{note}</p> : null}
    </BudgetsFrame>
  );
}
