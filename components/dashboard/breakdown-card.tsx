import Link from "next/link";

import { chartValue, type BreakdownSlice, type BreakdownType } from "@/lib/dashboard/breakdown";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";
import { cn } from "@/lib/utils";

import { chartSummary, legendLinkName } from "./breakdown-text";
import { DonutChart } from "./donut-chart";

// One breakdown card (unit 5.2): the title, the range or "As of today", then the donut (Assets) or a horizontal bar per
// category (owner's change of 2026-12-30, replacing the table), or a muted sentence ("No expenses this month.",
// "Not available"), then any notes. The donut labels every slice beside the ring with its name, amount and
// percentage; a bar has the same above it, and its length is its share of the total. A named category or account is a
// link, "Others" isn't. Server-safe: no hooks or data access.
// See context/feature-specs/phase-5/5.2-category-and-asset-charts.md.

export type BreakdownBody =
  | {
      kind: "chart";
      slices: readonly BreakdownSlice[];
      // The figure in the hole, already formatted.
      centreValue: string;
      // The end of each label link's name: "View transactions." or "View account."
      linkAction: string;
    }
  | {
      kind: "bars";
      // The bars' colour: the same as the trend chart's.
      type: BreakdownType;
      slices: readonly BreakdownSlice[];
      // The end of each row link's name: "View transactions."
      linkAction: string;
    }
  | { kind: "message"; text: string };

export interface BreakdownCardProps {
  id: string;
  title: string;
  subtitle: string | null;
  currency: CurrencyCode;
  body: BreakdownBody;
  notes: readonly (string | null)[];
  // Layout only, such as spanning grid columns.
  className?: string;
}

const BAR_CLASS: Readonly<Record<BreakdownType, string>> = {
  income: "bg-chart-income",
  expense: "bg-chart-expenses",
};

// The name (truncated, the full name in `title`) with the amount and percentage, over a bar on a track as long as the
// total. A named category's name is a link stretched over the whole row. The bar repeats the printed percentage, so it is
// hidden from screen readers.
function BarRow({
  slice,
  currency,
  type,
  linkAction,
}: {
  slice: BreakdownSlice;
  currency: CurrencyCode;
  type: BreakdownType;
  linkAction: string;
}) {
  return (
    <li
      className={cn(
        "relative flex min-h-11 flex-col justify-center gap-1.5 rounded-lg px-2 py-1.5",
        slice.href !== null && "transition-colors duration-200 hover:bg-page motion-reduce:transition-none",
      )}
    >
      <div className="flex items-baseline justify-between gap-3 text-sm">
        {slice.href === null ? (
          <span className="min-w-0 truncate text-ink" title={slice.name}>
            {slice.name}
          </span>
        ) : (
          <Link
            href={slice.href}
            aria-label={legendLinkName(slice, currency, linkAction)}
            title={slice.name}
            className="min-w-0 truncate text-ink outline-none after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-focus focus-visible:after:ring-inset"
          >
            {slice.name}
          </Link>
        )}
        <span className="shrink-0 font-medium text-ink tabular-nums">
          {formatMoney(slice.amount, currency)}
          <span className="ml-2 text-xs font-normal text-ink-muted">{slice.percent}</span>
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-fill" aria-hidden="true">
        <div
          data-slot="category-bar"
          className={cn("h-full min-w-1 rounded-full", slice.color === "others" ? "bg-chart-secondary" : BAR_CLASS[type])}
          style={{ width: `${chartValue(slice.share) * 100}%` }}
        />
      </div>
    </li>
  );
}

export function BreakdownCard({ id, title, subtitle, currency, body, notes, className }: BreakdownCardProps) {
  const shown = notes.filter((note): note is string => note !== null);
  return (
    <section
      aria-labelledby={id}
      className={cn("flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6", className)}
    >
      <div className="flex flex-col gap-1">
        <h3 id={id} className="text-sm font-semibold text-ink">
          {title}
        </h3>
        {subtitle === null ? null : <p className="text-xs text-ink-muted tabular-nums">{subtitle}</p>}
      </div>
      {body.kind === "chart" ? (
        // Centred in the card's spare height: the Assets card is as tall as the trend card beside it.
        <div className="flex flex-1 items-center">
          <DonutChart
            slices={body.slices.map((slice) => ({
              key: slice.key,
              name: slice.name,
              amountText: formatMoney(slice.amount, currency),
              percent: slice.percent,
              color: slice.color,
              value: chartValue(slice.share),
              href: slice.href,
              linkName: legendLinkName(slice, currency, body.linkAction),
            }))}
            centreValue={body.centreValue}
            summary={chartSummary(title, body.centreValue, body.slices)}
          />
        </div>
      ) : body.kind === "bars" ? (
        // Bled 8px into the card's padding on each side, so a row's hover fill doesn't touch the text.
        <ul className="-mx-2 flex flex-col gap-1">
          {body.slices.map((slice) => (
            <BarRow key={slice.key} slice={slice} currency={currency} type={body.type} linkAction={body.linkAction} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{body.text}</p>
      )}
      {shown.length === 0 ? null : (
        <div className="flex flex-col gap-1">
          {shown.map((note) => (
            <p key={note} className="text-xs text-ink-muted">
              {note}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
