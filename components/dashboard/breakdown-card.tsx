import Link from "next/link";

import { chartValue, type BreakdownSlice } from "@/lib/dashboard/breakdown";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";
import { cn } from "@/lib/utils";

import { chartSummary, legendLinkName } from "./breakdown-text";
import { DonutChart } from "./donut-chart";

// One breakdown card (unit 5.2): the title, the range or "As of today", then the donut (Assets) or a list
// (the categories, owner's change of 2026-12-21: no chart), or a muted sentence ("No expenses this month.",
// "Not available"), then any notes. The donut labels every slice beside the ring with its name, amount and
// percentage; the list is a table (Category | Amount | Share, column dividers in the theme's line colour, owner's
// change of 2026-12-21) with a row per slice. A named category or account is a link, "Others" isn't.
// Server-safe: no hooks or data access.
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
      kind: "list";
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

export const LIST_COLUMNS = { name: "Category", amount: "Amount", share: "Share" } as const;

// The cells' padding: the first column starts at the card's text edge, and a 1px divider in the line colour
// separates the columns.
const nameCell = "pr-3 pl-2 text-left";
const amountCell = "border-l border-line px-3 text-right";
const shareCell = "border-l border-line pr-2 pl-3 text-right";
const headCell = "h-8 text-xs font-medium text-ink-muted";
const bodyCell = "h-11 sm:h-9";

// A table row: the name (truncated, the full name in `title`), the amount, and the percentage. A named slice's
// name is a link stretched over the whole row, so the amount and share open it too.
function SliceRow({ slice, currency, linkAction }: { slice: BreakdownSlice; currency: CurrencyCode; linkAction: string }) {
  const name =
    slice.href === null ? (
      <span className="block truncate text-ink" title={slice.name}>
        {slice.name}
      </span>
    ) : (
      <Link
        href={slice.href}
        aria-label={legendLinkName(slice, currency, linkAction)}
        title={slice.name}
        className="block truncate text-ink outline-none after:absolute after:inset-0 after:rounded-sm after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-focus focus-visible:after:ring-inset"
      >
        {slice.name}
      </Link>
    );
  return (
    <tr
      className={cn(
        "relative border-t border-line",
        slice.href !== null && "transition-colors duration-200 hover:bg-fill motion-reduce:transition-none",
      )}
    >
      <td className={cn(bodyCell, nameCell)}>{name}</td>
      <td className={cn(bodyCell, amountCell, "text-ink tabular-nums")}>{formatMoney(slice.amount, currency)}</td>
      <td className={cn(bodyCell, shareCell, "text-xs text-ink-muted tabular-nums")}>{slice.percent}</td>
    </tr>
  );
}

export function BreakdownCard({ id, title, subtitle, currency, body, notes, className }: BreakdownCardProps) {
  const shown = notes.filter((note): note is string => note !== null);
  return (
    <section
      aria-labelledby={id}
      className={cn("flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6", className)}
    >
      <div className="flex flex-col gap-1">
        <h3 id={id} className="text-sm font-semibold text-ink">
          {title}
        </h3>
        {subtitle === null ? null : <p className="text-xs text-ink-muted tabular-nums">{subtitle}</p>}
      </div>
      {body.kind === "chart" ? (
        // Centred in the card's spare height: the Assets card is as tall as the two category cards beside it.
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
      ) : body.kind === "list" ? (
        // Bled 8px into the card's padding on each side, so a row's hover fill doesn't touch the text.
        <div className="-mx-2">
          <table className="w-full table-fixed border-collapse text-sm">
            <colgroup>
              <col />
              <col className="w-36" />
              <col className="w-18" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={cn(headCell, nameCell)}>
                  {LIST_COLUMNS.name}
                </th>
                <th scope="col" className={cn(headCell, amountCell)}>
                  {LIST_COLUMNS.amount}
                </th>
                <th scope="col" className={cn(headCell, shareCell)}>
                  {LIST_COLUMNS.share}
                </th>
              </tr>
            </thead>
            <tbody>
              {body.slices.map((slice) => (
                <SliceRow key={slice.key} slice={slice} currency={currency} linkAction={body.linkAction} />
              ))}
            </tbody>
          </table>
        </div>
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
