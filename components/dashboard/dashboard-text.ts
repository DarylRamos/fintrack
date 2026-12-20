import { historyTotalsNote } from "@/components/money/conversion-text";
import { isCurrentPeriod, periodPhrase, type DashboardPeriod } from "@/lib/dashboard/period";
import type { DashboardSummary, SummaryFigure } from "@/lib/dashboard/summary";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// The dashboard summary's wording (unit 5.1), kept apart from the components so it is unit-tested directly.
// No hooks or data access. See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, The figures,
// States and Links.

export const NOT_AVAILABLE = "Not available";
export const NO_INVESTMENTS = "No investments yet";

// "SGD 4,210.00", "-SGD 120.00" (negative savings keep their sign), or "Not available".
export function figureText(figure: SummaryFigure, currency: CurrencyCode): string {
  return figure.kind === "amount" ? formatMoney(figure.amount, currency) : NOT_AVAILABLE;
}

// The card link's accessible name: "Income this month, SGD 4,210.00. View transactions." ("in November 2026",
// "this year", "in 2025", "all time").
export function cardLinkName(label: string, period: DashboardPeriod, today: string, text: string): string {
  return `${label} ${periodPhrase(period, today)}, ${text}. View transactions.`;
}

// Shown under the cards when the period has no income or expense at all: "…recorded this month yet.",
// "…recorded in November 2026.", "…recorded yet." (All time).
export function emptyText(period: DashboardPeriod, today: string): string {
  if (period.kind === "all") {
    return "No income or expenses recorded yet.";
  }
  const phrase = periodPhrase(period, today);
  return isCurrentPeriod(period, today)
    ? `No income or expenses recorded ${phrase} yet.`
    : `No income or expenses recorded ${phrase}.`;
}

// The muted lines under the cards: the empty sentence, or the rates used and what was left out (3.3's
// wording); none when every entry is in the preferred currency.
export function summaryNote(summary: DashboardSummary, period: DashboardPeriod, today: string): string | null {
  if (summary.empty) {
    return emptyText(period, today);
  }
  return summary.totals === null ? null : historyTotalsNote(summary.totals);
}
