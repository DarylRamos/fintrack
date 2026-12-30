import { CircleAlert, TriangleAlert } from "lucide-react";

import type { BudgetState, BudgetUsage } from "@/lib/budgets/usage";
import { cn } from "@/lib/utils";

import { meterText, remainingText, STATE_WORDS } from "./budget-text";

// A budget's usage bar and the line under it (unit 6.1). Server-safe, no client code. A plain track with a fill
// whose width is the share of the limit, capped at full (lib/budgets/usage.ts's `fill`, made by chartValue):
// slate under the alert level, warning from it up to the limit, error past it. The state is also said in words
// with an icon, never by colour alone. On a budget's page the bar is a `meter` with the figures as its spoken
// value; inside a row (one link whose name already says everything) it is hidden from screen readers. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, The usage bar.

type AmountUsage = Extract<BudgetUsage, { kind: "amount" }>;

const FILL_CLASS: Readonly<Record<BudgetState, string>> = {
  under: "bg-chart-primary",
  nearing: "bg-warning",
  over: "bg-error",
};

export function UsageBar({
  usage,
  currency,
  decorative = false,
  label = "Spent this month",
}: {
  usage: AmountUsage;
  currency: string;
  decorative?: boolean;
  label?: string;
}) {
  const meter = decorative
    ? { "aria-hidden": true as const }
    : {
        role: "meter",
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        // A whole percent for the attribute, capped at 100; the spoken value carries the real figures.
        "aria-valuenow": Math.round(usage.fill * 100),
        "aria-valuetext": meterText(usage, currency),
        "aria-label": label,
      };
  return (
    <div {...meter} className="h-2 w-full overflow-hidden rounded-full bg-fill">
      <div
        className={cn(
          "h-full rounded-full transition-colors duration-200 motion-reduce:transition-none",
          FILL_CLASS[usage.state],
        )}
        style={{ width: `${usage.fill * 100}%` }}
      />
    </div>
  );
}

// "Nearing limit · SGD 72.00 left · 82%": the state's words and icon first when nearing or over.
export function UsageLine({ usage, currency, className }: { usage: AmountUsage; currency: string; className?: string }) {
  const words = STATE_WORDS[usage.state];
  const Icon = usage.state === "over" ? CircleAlert : TriangleAlert;
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted tabular-nums", className)}>
      {words ? (
        <span className={cn("inline-flex items-center gap-1 font-medium", usage.state === "over" ? "text-error" : "text-warning")}>
          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
          {words}
          <span aria-hidden="true" className="font-normal text-ink-muted">
            ·
          </span>
        </span>
      ) : null}
      <span>{remainingText(usage, currency)}</span>
    </p>
  );
}
