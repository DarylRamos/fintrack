import { ChevronRight } from "lucide-react";

import type { Trend, TrendUnit } from "@/lib/dashboard/trend";
import { formatMoneyCompact } from "@/lib/money/format";
import { cn } from "@/lib/utils";

import { NOT_AVAILABLE } from "./dashboard-text";
import { TrendChart } from "./trend-chart";
import {
  axisLabel,
  bucketColumn,
  NO_ENTRIES,
  rowName,
  SERIES_LABELS,
  SHOW_TABLE,
  tableOnlyText,
  tooltipLabel,
  trendFigureText,
  trendNote,
  trendRangeLabel,
  trendSummary,
  trendTitle,
} from "./trend-text";

// The trend card (unit 5.3): the title, the range, then the chart with "Show as table" (closed), or the table
// alone (fewer than four buckets), or a muted sentence (no entries, "Not available"), then the rate note. The
// table is plain text, newest first, with the month as a row header and no links (the owner's answer E: the
// period picker opens a month). Server-safe: no hooks or data access.
// See context/feature-specs/phase-5/5.3-spending-and-income-trends.md.

export const TREND_CARD_ID = "dashboard-trend-title";

type Shown = Extract<Trend, { kind: "chart" | "table-only" }>;

const firstCell = "pr-3 pl-2 text-left";
const amountCell = "border-l border-line px-2 text-right @md:px-3";
const lastCell = "border-l border-line px-2 text-right @md:pl-3";
const headCell = "h-8 text-xs font-medium text-ink-muted whitespace-nowrap";
const bodyCell = "h-11 sm:h-9 tabular-nums";

function TrendTable({ trend, unit }: { trend: Shown; unit: TrendUnit }) {
  const rows = [...trend.points].reverse();
  return (
    // Bled 8px into the card's padding, as 5.2's tables; it scrolls inside its own box if it must, never the
    // page. In a narrow card (a phone, or half a small desktop) it is tighter, with short month names that can wrap.
    <div className="@container -mx-2 overflow-x-auto">
      <table className="w-full border-collapse text-xs @md:text-sm">
        <caption className="sr-only">{trendTitle(unit)}</caption>
        <thead>
          <tr>
            <th scope="col" className={cn(headCell, firstCell)}>
              {bucketColumn(unit)}
            </th>
            <th scope="col" className={cn(headCell, amountCell)}>
              {SERIES_LABELS.income}
            </th>
            <th scope="col" className={cn(headCell, amountCell)}>
              {SERIES_LABELS.expenses}
            </th>
            <th scope="col" className={cn(headCell, lastCell)}>
              {SERIES_LABELS.savings}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((point) => (
            <tr key={point.key} className="border-t border-line">
              <th scope="row" className={cn(bodyCell, firstCell, "font-normal text-ink @md:whitespace-nowrap")}>
                <span className="@md:hidden">{rowName(point, unit, true)}</span>
                <span className="hidden @md:inline">{rowName(point, unit)}</span>
              </th>
              <td className={cn(bodyCell, amountCell, "whitespace-nowrap text-ink")}>{trendFigureText(point.income, trend.currency)}</td>
              <td className={cn(bodyCell, amountCell, "whitespace-nowrap text-ink")}>{trendFigureText(point.expenses, trend.currency)}</td>
              <td className={cn(bodyCell, lastCell, "whitespace-nowrap text-ink")}>{trendFigureText(point.savings, trend.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChartBody({ trend }: { trend: Shown }) {
  const unit = trend.window.unit;
  return (
    <>
      <TrendChart
        points={trend.points.map((point, index) => ({
          key: point.key,
          axisLabel: axisLabel(point.key, index, unit),
          tooltipLabel: tooltipLabel(point, unit),
          incomeText: trendFigureText(point.income, trend.currency),
          expensesText: trendFigureText(point.expenses, trend.currency),
          savingsText: trendFigureText(point.savings, trend.currency),
          income: point.incomeValue,
          expenses: point.expensesValue,
          highlighted: point.highlighted,
        }))}
        ticks={trend.ticks.map((tick) => ({ value: tick.value, label: formatMoneyCompact(tick.amount, trend.currency) }))}
        summary={trendSummary(trend)}
        labels={SERIES_LABELS}
      />
      <details className="group flex flex-col gap-2">
        <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-sm text-sm font-medium text-ink outline-none focus-visible:ring-2 focus-visible:ring-focus sm:min-h-9 [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="h-4 w-4 text-ink-muted transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none"
            aria-hidden="true"
          />
          {SHOW_TABLE}
        </summary>
        <TrendTable trend={trend} unit={unit} />
      </details>
    </>
  );
}

export function TrendCard({ trend }: { trend: Trend }) {
  const unit: TrendUnit = trend.kind === "empty" ? "month" : trend.window.unit;
  const note = trendNote(trend);
  return (
    <section
      aria-labelledby={TREND_CARD_ID}
      data-slot="trend-card"
      className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6"
    >
      <div className="flex flex-col gap-1">
        <h3 id={TREND_CARD_ID} className="text-sm font-semibold text-ink">
          {trendTitle(unit)}
        </h3>
        {trend.kind === "empty" ? null : (
          <p className="text-xs text-ink-muted tabular-nums">{trendRangeLabel(trend.window)}</p>
        )}
      </div>
      {trend.kind === "chart" ? (
        <ChartBody trend={trend} />
      ) : trend.kind === "table-only" ? (
        <>
          <p className="text-sm text-ink-muted">{tableOnlyText(unit)}</p>
          <TrendTable trend={trend} unit={unit} />
        </>
      ) : (
        <p className="text-sm text-ink-muted">{trend.kind === "empty" ? NO_ENTRIES : NOT_AVAILABLE}</p>
      )}
      {note === null ? null : <p className="text-xs text-ink-muted">{note}</p>}
    </section>
  );
}
