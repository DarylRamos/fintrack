"use client";

import { useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, Rectangle, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";

import { chartWarningPath } from "./chart-warning";
import { nextIndex } from "./chart-keys";
import { useWidth } from "./use-width";

// The dashboard's budgets chart (unit 6.5), on shadcn's Chart component: a bar per month (or year) for the spending in
// its budgets, a short line across it at the total budget, and a warning sign above a bar that went over, so colour
// never carries it alone. The only file that imports Recharts' bar parts. As the trend chart (unit 5.3), it gets plain
// values from the server: every label is text, and `spent`/`limit` are drawing numbers only (a share of the axis's top
// tick; null draws nothing). See context/feature-specs/phase-6/6.5-monthly-budgets-and-year-chart.md, The chart.

export interface BudgetsChartPoint {
  key: string;
  axisLabel: string;
  tooltipLabel: string;
  // Null where there was no budget.
  spentText: string | null;
  limitText: string | null;
  resultText: string;
  over: boolean;
  spent: number | null;
  limit: number | null;
}

export interface BudgetsChartProps {
  points: readonly BudgetsChartPoint[];
  ticks: readonly { value: number; label: string }[];
  summary: string;
  labels: { within: string; over: string; limit: string; spent: string };
}

const CONFIG = {
  spent: { color: "var(--chart-primary)" },
  over: { color: "var(--state-error)" },
} satisfies ChartConfig;

const Y_AXIS_WIDTH = 56;
const MAX_BAR = 32;

function Warning({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" className={className} aria-hidden="true">
      <path d={chartWarningPath(6, 0.5)} fill="var(--state-error)" />
      <path d="M6 4.2v3M6 8.6v.6" stroke="var(--bg-surface)" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function Legend({ labels }: { labels: BudgetsChartProps["labels"] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-xs bg-chart-primary" aria-hidden="true" />
        {labels.within}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-xs bg-error" aria-hidden="true" />
        <Warning className="size-3" />
        {labels.over}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-0.5 w-4 bg-ink-muted" aria-hidden="true" />
        {labels.limit}
      </li>
    </ul>
  );
}

function BudgetsTooltip({
  active,
  payload,
  labels,
}: {
  active?: boolean;
  payload?: readonly { payload?: BudgetsChartPoint }[];
  labels: BudgetsChartProps["labels"];
}) {
  const point = payload?.[0]?.payload;
  if (!active || point === undefined) {
    return null;
  }
  const rows = [
    { name: labels.spent, value: point.spentText },
    { name: labels.limit, value: point.limitText },
  ];
  return (
    <div
      data-slot="budgets-tooltip"
      className="grid max-w-60 min-w-44 items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl"
    >
      <div className="font-medium text-ink">{point.tooltipLabel}</div>
      {rows.map((row) =>
        row.value === null ? null : (
          <div key={row.name} className="flex items-center gap-2">
            <span className="text-ink-muted">{row.name}</span>
            <span className="ml-auto pl-3 font-medium text-ink tabular-nums">{row.value}</span>
          </div>
        ),
      )}
      <div className={point.over ? "font-medium text-error" : "text-ink-muted"}>{point.resultText}</div>
    </div>
  );
}

interface ShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: BudgetsChartPoint;
}

function BarShape({ x, y, width, height, payload }: ShapeProps) {
  return (
    <Rectangle
      x={x}
      y={y}
      width={width}
      height={height}
      radius={[4, 4, 0, 0]}
      fill={payload?.over ? "var(--color-over)" : "var(--color-spent)"}
    />
  );
}

interface DotProps {
  cx?: number;
  cy?: number;
  index?: number;
  value?: unknown;
  payload?: BudgetsChartPoint;
}

function drawn({ cx, cy, value }: DotProps): boolean {
  return cx !== undefined && cy !== undefined && value !== null && value !== undefined;
}

export function BudgetsChart({ points, ticks, summary, labels }: BudgetsChartProps) {
  const [shown, setShown] = useState<number | null>(null);
  const figureRef = useRef<HTMLElement>(null);
  const width = useWidth(figureRef);
  const tickLabels = new Map(ticks.map((tick) => [tick.value, tick.label]));
  const axisLabels = new Map(points.map((point) => [point.key, point.axisLabel]));
  const lastDrawn = points.findLastIndex((point) => point.spentText !== null);
  const start = lastDrawn === -1 ? points.length - 1 : lastDrawn;
  const band = width === null || width === 0 ? 0 : (width - Y_AXIS_WIDTH - 12) / Math.max(points.length, 1);
  const bar = Math.max(6, Math.min(MAX_BAR, Math.round(band * 0.55)));
  const half = Math.min(band * 0.45, bar / 2 + 6);

  // The sign sits above the bar and its budget line, whichever is higher.
  const data = points.map((point) => ({
    ...point,
    sign: point.over && point.spent !== null ? Math.max(point.spent, point.limit ?? 0) : null,
  }));

  function limitLine(props: DotProps) {
    const key = `limit-${props.index}`;
    if (!drawn(props)) {
      return <g key={key} />;
    }
    return (
      <g key={key} data-slot="budget-line">
        {/* Outlined in the card's colour, so it shows across the bar in both themes. */}
        <line x1={props.cx! - half} x2={props.cx! + half} y1={props.cy} y2={props.cy} stroke="var(--bg-surface)" strokeWidth={4} />
        <line x1={props.cx! - half} x2={props.cx! + half} y1={props.cy} y2={props.cy} stroke="var(--text-muted)" strokeWidth={2} />
      </g>
    );
  }

  function warning(props: DotProps) {
    const key = `sign-${props.index}`;
    if (!drawn(props)) {
      return <g key={key} />;
    }
    const top = props.cy! - 16;
    return (
      <g key={key} data-slot="over-sign">
        <path d={chartWarningPath(props.cx!, top)} fill="var(--state-error)" />
        <path
          d={`M${props.cx} ${top + 3.7}v3M${props.cx} ${top + 8.1}v.6`}
          stroke="var(--bg-surface)"
          strokeWidth={1.2}
          strokeLinecap="round"
        />
      </g>
    );
  }

  // Only the figure's own keys and focus.
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }
    const next = nextIndex(event.key, shown, points.length, start);
    if (next !== undefined) {
      event.preventDefault();
      setShown(next);
    }
  }
  function onFocus(event: FocusEvent<HTMLElement>) {
    if (event.target === event.currentTarget) {
      setShown(start);
    }
  }
  function onBlur(event: FocusEvent<HTMLElement>) {
    if (event.target === event.currentTarget) {
      setShown(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Legend labels={labels} />
      <figure
        ref={figureRef}
        tabIndex={0}
        aria-label={summary}
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        className="relative m-0 h-44 w-full rounded-lg ring-offset-2 ring-offset-surface outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {width === 0 ? null : (
          <ChartContainer config={CONFIG} className="aspect-auto size-full">
            {/* The top margin leaves room for a sign above the tallest bar. */}
            <ComposedChart accessibilityLayer={false} data={data} margin={{ top: 20, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border-default)" />
              <XAxis
                dataKey="key"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                interval="preserveStartEnd"
                minTickGap={4}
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
                // A month with no budget still says so.
                filterNull={false}
                cursor={{ fill: "var(--bg-muted)" }}
                content={<BudgetsTooltip labels={labels} />}
              />
              <Bar dataKey="spent" name="spent" barSize={bar} shape={BarShape} isAnimationActive={false} />
              <Line dataKey="limit" name="limit" stroke="none" dot={limitLine} activeDot={false} isAnimationActive={false} />
              <Line dataKey="sign" name="sign" stroke="none" dot={warning} activeDot={false} isAnimationActive={false} />
            </ComposedChart>
          </ChartContainer>
        )}
      </figure>
    </div>
  );
}
