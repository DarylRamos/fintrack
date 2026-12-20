"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FocusEvent, type Key, type KeyboardEvent, type RefObject } from "react";
import { Label, Pie, PieChart, Sector, type PieSectorShapeProps } from "recharts";

import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import type { SliceColor } from "@/lib/dashboard/breakdown";
import { cn } from "@/lib/utils";

import { BASE_HEIGHT, INNER_RADIUS, layoutDonut, OUTER_RADIUS, POP, type SliceLabel } from "./donut-layout";

// A breakdown's donut (unit 5.2), built on shadcn's Chart component (ChartContainer, ChartConfig,
// ChartTooltip). The only file that imports Recharts. It gets plain values from the server: each slice's
// name, its amount and percentage already as text, its colour slot, and `value`, the drawing number made by
// lib/dashboard/breakdown.ts's chartValue. Nothing shown comes from `value`: it only places the slices and
// their labels (donut-layout.ts). Largest slice at 12 o'clock, clockwise; "Others" last and grey; a 1px line of
// the card's colour between slices. Every slice is labelled beside the ring with a line in its colour (no
// legend, owner's change of 2026-12-21); hovering a slice or its label pops the slice out. Recharts' "auto"
// animation is off for users who prefer reduced motion.
// See context/feature-specs/phase-5/5.2-category-and-asset-charts.md.

export interface DonutSlice {
  key: string;
  name: string;
  amountText: string;
  percent: string;
  color: SliceColor;
  value: number;
  // Where the label links to (the category's transactions or the account), or null for "Others".
  href: string | null;
  // The link's accessible name: "Food, SGD 1,310.00, 42%. View transactions."
  linkName: string;
}

export interface DonutChartProps {
  slices: readonly DonutSlice[];
  // The figure in the hole (the total), with no caption.
  centreValue: string;
  // The accessible summary of the whole chart.
  summary: string;
}

// Every slot's colour comes from the tokens in app/globals.css, which follow the theme.
const chartConfig = {
  slot1: { label: "1", color: "var(--chart-cat-1)" },
  slot2: { label: "2", color: "var(--chart-cat-2)" },
  slot3: { label: "3", color: "var(--chart-cat-3)" },
  slot4: { label: "4", color: "var(--chart-cat-4)" },
  slot5: { label: "5", color: "var(--chart-cat-5)" },
  others: { label: "Others", color: "var(--chart-secondary)" },
} satisfies ChartConfig;

// A slot's key in chartConfig. The label lines are drawn outside ChartContainer, where its --color-* variables
// don't reach, so they take the token from chartConfig directly.
function colorKey(color: SliceColor): keyof typeof chartConfig {
  return color === "others" ? "others" : `slot${color}`;
}

// The hole is about 100px across: longer amounts step down a size so they fit.
function centreClass(text: string): string {
  if (text.length <= 8) {
    return "text-base";
  }
  if (text.length <= 10) {
    return "text-sm";
  }
  return text.length <= 12 ? "text-xs" : "text-[10px]";
}

// Each slice; the hovered (or keyboard-chosen) one pops out a little. Marked with data-active and its place in
// the ring, so a test can tell which slice is shown. Recharts passes a React key among the props: it is taken out before the rest are
// spread, which React doesn't allow with a key.
function SliceShape({ key, ...props }: PieSectorShapeProps & { key?: Key | null }) {
  const { isActive, outerRadius, index } = props;
  if (!isActive) {
    return <Sector key={key} {...props} />;
  }
  return (
    <g key={key} data-active="true" data-index={index}>
      <Sector {...props} outerRadius={outerRadius + POP} />
    </g>
  );
}

// A slice's label beside the ring: the name above the line, "₱200.00 · 95%" below it (or the amount and the
// percentage on two lines when that doesn't fit), aligned to the chart's edge, with no box. A named category
// or account is a link (to its transactions or the account); "Others" isn't. Hovering or focusing a label pops
// its slice.
function SliceLabelText({
  slice,
  label,
  onShow,
  onHide,
}: {
  slice: DonutSlice;
  label: SliceLabel;
  onShow: () => void;
  onHide: () => void;
}) {
  const right = label.side === "right";
  const text = (
    <>
      <span className="max-w-full truncate font-semibold text-ink" title={slice.name}>
        {slice.name}
      </span>
      {label.oneLine ? (
        <span className="mt-[5px] whitespace-nowrap text-ink-muted tabular-nums">
          {slice.amountText} · {slice.percent}
        </span>
      ) : (
        <span className="mt-[5px] flex flex-col text-ink-muted tabular-nums">
          <span className="whitespace-nowrap">{slice.amountText}</span>
          <span className="whitespace-nowrap">{slice.percent}</span>
        </span>
      )}
    </>
  );
  const className = cn(
    "absolute flex flex-col text-xs leading-4",
    right ? "items-end text-right" : "items-start text-left",
  );
  // The name's line sits just above the drawn line, the details just below it.
  const style = { left: label.left, top: label.y - 18, width: label.width };
  if (slice.href === null) {
    return (
      <div data-slot="slice-label" className={className} style={style} onMouseEnter={onShow} onMouseLeave={onHide}>
        {text}
      </div>
    );
  }
  return (
    <Link
      data-slot="slice-label"
      href={slice.href}
      aria-label={slice.linkName}
      className={cn(
        className,
        "rounded-sm outline-none hover:[&>span:first-child]:underline focus-visible:ring-2 focus-visible:ring-focus",
      )}
      style={style}
      onMouseEnter={onShow}
      onMouseLeave={onHide}
      onFocus={onShow}
      onBlur={onHide}
    >
      {text}
    </Link>
  );
}

// Keyboard: Tab focuses the chart and pops the largest slice; the arrow keys move between slices (Home and
// End to the first and last), Escape puts it back. Tab then moves on to the labels' links. Recharts' own keyboard layer finds a
// slice by an axis position, which a pie hasn't got (3.8: focus shows an empty tooltip), so it is off and the
// tooltip, which picks the slice that pops, is driven here through its `active` and `defaultIndex`.
function nextIndex(key: string, current: number | null, count: number): number | null | undefined {
  const at = current ?? 0;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return current === null ? 0 : Math.min(at + 1, count - 1);
    case "ArrowLeft":
    case "ArrowUp":
      return current === null ? 0 : Math.max(at - 1, 0);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "Escape":
      return null;
    default:
      return undefined;
  }
}

// The element's width, or 0 while it has no size. Recharts warns ("The width(0) and height(0) of chart should
// be greater than 0") whenever its container measures 0x0: the page hidden for a moment (a browser's device
// toolbar switching views) or the dashboard kept hidden by Next.js after leaving it. The chart is drawn only
// while its box has a size, so Recharts never measures zero. Null until measured, so the server and the first
// paint draw the ring (the labels come once the width is known).
function useWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        const { width: w, height: h } = entry.contentRect;
        setWidth(w > 0 && h > 0 ? w : 0);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

export function DonutChart({ slices, centreValue, summary }: DonutChartProps) {
  const [shown, setShown] = useState<number | null>(null);
  const figureRef = useRef<HTMLElement>(null);
  const width = useWidth(figureRef);
  const data = slices.map((slice) => ({
    ...slice,
    fill: `var(--color-${colorKey(slice.color)})`,
  }));
  const layout =
    width === null || width === 0
      ? null
      : layoutDonut(
          slices.map((slice) => ({ value: slice.value, details: `${slice.amountText} · ${slice.percent}` })),
          width,
        );

  // Only the figure's own keys and focus: a label link's focus also bubbles here.
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }
    const next = nextIndex(event.key, shown, slices.length);
    if (next !== undefined) {
      event.preventDefault();
      setShown(next);
    }
  }
  function onFocus(event: FocusEvent<HTMLElement>) {
    if (event.target === event.currentTarget) {
      setShown(0);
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
      className="relative m-0 mx-auto w-full max-w-xl rounded-lg ring-offset-2 ring-offset-surface outline-none focus-visible:ring-2 focus-visible:ring-focus"
      style={{ height: layout?.height ?? BASE_HEIGHT }}
    >
      {width === 0 ? null : (
        <ChartContainer config={chartConfig} className="aspect-auto size-full">
          <PieChart accessibilityLayer={false}>
            {/* Recharts' tooltip only tracks the hovered slice (or the keyboard's and the labels', through
                active and defaultIndex); it draws nothing: the slice's shape pops it out. */}
            <ChartTooltip
              active={shown === null ? undefined : true}
              defaultIndex={shown ?? undefined}
              cursor={false}
              content={() => null}
            />
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              startAngle={90}
              endAngle={-270}
              innerRadius={INNER_RADIUS}
              outerRadius={OUTER_RADIUS}
              paddingAngle={0}
              stroke="var(--color-surface)"
              strokeWidth={slices.length > 1 ? 1 : 0}
              shape={SliceShape}
              rootTabIndex={-1}
            >
              <Label
                content={({ viewBox }) => {
                  if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) {
                    return null;
                  }
                  const cx = Number(viewBox.cx);
                  const cy = Number(viewBox.cy);
                  return (
                    <text
                      x={cx}
                      y={cy}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className={cn("fill-ink font-semibold tabular-nums", centreClass(centreValue))}
                    >
                      {centreValue}
                    </text>
                  );
                }}
              />
            </Pie>
          </PieChart>
        </ChartContainer>
      )}
      {layout === null ? null : (
        <>
          <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
            {layout.labels.map((label, index) => (
              <polyline
                key={slices[index]!.key}
                points={label.points.map(([x, y]) => `${x},${y}`).join(" ")}
                fill="none"
                stroke={chartConfig[colorKey(slices[index]!.color)].color}
                strokeWidth={1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </svg>
          {layout.labels.map((label, index) => (
            <SliceLabelText
              key={slices[index]!.key}
              slice={slices[index]!}
              label={label}
              onShow={() => setShown(index)}
              onHide={() => setShown(null)}
            />
          ))}
        </>
      )}
    </figure>
  );
}
