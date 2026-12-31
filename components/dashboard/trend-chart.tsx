"use client";

import { useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { nextIndex } from "./chart-keys";
import { useWidth } from "./use-width";

// The dashboard's trend chart (unit 5.3), built on shadcn's Chart component (ChartContainer, ChartConfig,
// ChartTooltip, ChartLegend with ChartLegendContent). The only file that imports Recharts' area parts. It gets
// plain values from the server: each bucket's labels and figures already as text, and `income`/`expenses`, the
// drawing numbers made by lib/dashboard/trend.ts through chartValue (a share of the axis's top tick, 0 to 1;
// null draws a gap). Nothing shown comes from them: the tooltip reads the text, and the y-axis labels are the
// tick amounts, formatted on the server. Two smooth, overlapping gradient areas over faint vertical lines (owner's sample
// of 2026-12-30); Income's edge is solid and Expenses' dashed, so colour never carries the meaning alone. The curve
// (monotone) passes through every month's figure and never rises or dips past it. See context/feature-specs/phase-5/5.3-spending-and-income-trends.md, The chart.

export interface TrendChartPoint {
  key: string;
  axisLabel: string;
  tooltipLabel: string;
  incomeText: string;
  expensesText: string;
  savingsText: string;
  income: number | null;
  expenses: number | null;
  highlighted: boolean;
}

export interface TrendChartTick {
  value: number;
  label: string;
}

export interface TrendChartProps {
  points: readonly TrendChartPoint[];
  ticks: readonly TrendChartTick[];
  // The accessible summary of the whole chart.
  summary: string;
  labels: { income: string; expenses: string; savings: string };
}

const DASH = "5 4";

// A short line in the series' colour and style, for the legend and the tooltip.
function SolidSwatch() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <line x1="0" y1="6" x2="12" y2="6" stroke="var(--color-income)" strokeWidth="2" />
    </svg>
  );
}

function DashedSwatch() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <line x1="0" y1="6" x2="12" y2="6" stroke="var(--color-expenses)" strokeWidth="2" strokeDasharray="5 2" />
    </svg>
  );
}

// Both colours come from the tokens in app/globals.css, which follow the theme.
function chartConfig(labels: TrendChartProps["labels"]) {
  return {
    income: { label: labels.income, color: "var(--chart-income)", icon: SolidSwatch },
    expenses: { label: labels.expenses, color: "var(--chart-expenses)", icon: DashedSwatch },
  } satisfies ChartConfig;
}

// Keyboard: Tab focuses the chart and shows the last bucket; Left and Right move (Home and End to the first and
// last), Escape hides. Recharts 3.8's own keyboard layer has only Left, Right and Enter and starts from the
// first point, so it is off and the tooltip is driven here through its `active` and `defaultIndex`, as 5.2's
// donut does.
// The keys themselves are in chart-keys.ts, shared with the budgets chart (unit 6.5).

// The tooltip: the bucket, then Income, Expenses and Savings with their swatches, all from the text the server
// formatted. shadcn's ChartTooltipContent prints the drawn value and has no row for Savings (not a line), so
// this follows its look with the figures' own text.
function TrendTooltip({
  active,
  payload,
  labels,
}: {
  active?: boolean;
  payload?: readonly { payload?: TrendChartPoint }[];
  labels: TrendChartProps["labels"];
}) {
  const point = payload?.[0]?.payload;
  if (!active || point === undefined) {
    return null;
  }
  const rows = [
    { name: labels.income, value: point.incomeText, swatch: <SolidSwatch /> },
    { name: labels.expenses, value: point.expensesText, swatch: <DashedSwatch /> },
    { name: labels.savings, value: point.savingsText, swatch: null },
  ];
  return (
    <div
      data-slot="trend-tooltip"
      className="grid min-w-44 items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl"
    >
      <div className="font-medium text-ink">{point.tooltipLabel}</div>
      <div className="grid gap-1.5">
        {rows.map((row) => (
          <div key={row.name} className="flex items-center gap-2">
            <span className="flex size-3 shrink-0 items-center [&>svg]:size-3">{row.swatch}</span>
            <span className="text-ink-muted">{row.name}</span>
            <span className="ml-auto pl-3 font-medium text-ink tabular-nums">{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// A dot only where it is needed: on the chosen month, and on a month between two gaps, which has no area to show it.
function makeDot(color: string, series: "income" | "expenses", points: readonly TrendChartPoint[]) {
  function Dot(props: { cx?: number; cy?: number; index?: number; value?: unknown }) {
    const { cx, cy, index } = props;
    const point = index === undefined ? undefined : points[index];
    const alone =
      index !== undefined && (points[index - 1]?.[series] ?? null) === null && (points[index + 1]?.[series] ?? null) === null;
    if (cx === undefined || cy === undefined || point === undefined || point[series] === null || !(point.highlighted || alone)) {
      return <g key={`dot-${color}-${index}`} />;
    }
    return <circle key={`dot-${color}-${index}`} cx={cx} cy={cy} r={4} fill={color} stroke="var(--bg-surface)" strokeWidth={2} />;
  }
  return Dot;
}

const Y_AXIS_WIDTH = 56;

export function TrendChart({ points, ticks, summary, labels }: TrendChartProps) {
  const [shown, setShown] = useState<number | null>(null);
  const figureRef = useRef<HTMLElement>(null);
  const width = useWidth(figureRef);
  const config = chartConfig(labels);
  const tickLabels = new Map(ticks.map((tick) => [tick.value, tick.label]));
  const axisLabels = new Map(points.map((point) => [point.key, point.axisLabel]));
  const highlight = points.find((point) => point.highlighted)?.key ?? null;
  const id = useId().replaceAll(":", "");

  // Only the figure's own keys and focus.
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }
    const next = nextIndex(event.key, shown, points.length);
    if (next !== undefined) {
      event.preventDefault();
      setShown(next);
    }
  }
  function onFocus(event: FocusEvent<HTMLElement>) {
    if (event.target === event.currentTarget) {
      setShown(points.length - 1);
    }
  }
  function onBlur(event: FocusEvent<HTMLElement>) {
    if (event.target === event.currentTarget) {
      setShown(null);
    }
  }

  return (
    <figure
      ref={figureRef}
      tabIndex={0}
      aria-label={summary}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      className="relative m-0 h-50 w-full rounded-lg ring-offset-2 ring-offset-surface outline-none focus-visible:ring-2 focus-visible:ring-focus sm:h-60"
    >
      {width === 0 ? null : (
        <ChartContainer config={config} className="aspect-auto size-full">
          <AreaChart accessibilityLayer={false} data={[...points]} margin={{ top: 4, right: 20, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`${id}-income`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-income)" stopOpacity={0.45} />
                <stop offset="100%" stopColor="var(--color-income)" stopOpacity={0.2} />
              </linearGradient>
              <linearGradient id={`${id}-expenses`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-expenses)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--color-expenses)" stopOpacity={0.75} />
              </linearGradient>
            </defs>
            {/* In the areas' own order, Income first (Recharts sorts by name unless told not to). */}
            <ChartLegend
              verticalAlign="top"
              itemSorter={null}
              content={<ChartLegendContent verticalAlign="top" className="justify-start pl-1" />}
            />
            {/* A line at every month, even one whose label has no room. */}
            <CartesianGrid
              horizontal={false}
              stroke="var(--border-default)"
              verticalCoordinatesGenerator={({ offset }) =>
                points.map((_, index) => (offset.left ?? 0) + ((offset.width ?? 0) * index) / Math.max(points.length - 1, 1))
              }
            />
            {highlight === null ? null : (
              <ReferenceLine x={highlight} stroke="var(--text-muted)" strokeDasharray="2 3" />
            )}
            <XAxis
              dataKey="key"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval="preserveStartEnd"
              minTickGap={20}
              tickFormatter={(key: string) => axisLabels.get(key) ?? key}
            />
            <YAxis
              type="number"
              domain={[0, 1]}
              ticks={ticks.map((tick) => tick.value)}
              tickLine={false}
              axisLine={false}
              tickMargin={4}
              width={Y_AXIS_WIDTH}
              tickFormatter={(value: number) => tickLabels.get(value) ?? ""}
            />
            <ChartTooltip
              active={shown === null ? undefined : true}
              defaultIndex={shown ?? undefined}
              cursor={{ stroke: "var(--border-default)" }}
              content={<TrendTooltip labels={labels} />}
            />
            <Area
              dataKey="income"
              name="income"
              type="monotone"
              stroke="var(--color-income)"
              strokeWidth={2}
              fill={`url(#${id}-income)`}
              fillOpacity={1}
              dot={makeDot("var(--color-income)", "income", points)}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
            <Area
              dataKey="expenses"
              name="expenses"
              type="monotone"
              stroke="var(--color-expenses)"
              strokeWidth={2}
              strokeDasharray={DASH}
              fill={`url(#${id}-expenses)`}
              fillOpacity={1}
              dot={makeDot("var(--color-expenses)", "expenses", points)}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </figure>
  );
}
