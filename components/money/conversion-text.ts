import type { BalanceTotal, ConvertedFigure, HistoryTotals } from "@/lib/fx/conversion";
import { formatCalendarDate } from "@/lib/dates";
import { isZeroAmount } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// The wording of converted figures (unit 3.3), kept apart from the components so it is unit-tested
// directly. No hooks or data access. Every converted figure names the rates' source and date (ui-context.md
// → Money and Data Display). See context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md, Where
// converted figures show.

// How a converted amount carries its sign: as its entry shows it (an expense "-", an income "+"), or as a
// signed balance.
export type AmountSign = "expense" | "income" | "balance";

// "-SGD 45.20", "+SGD 2,500.00", "SGD 1,234.50" or "-SGD 12.00" for a balance. Zero carries no sign.
export function signedMoney(amount: string, currency: CurrencyCode, sign: AmountSign): string {
  if (sign === "balance" || isZeroAmount(amount)) {
    return formatMoney(amount, currency);
  }
  return sign === "expense" ? formatMoney(`-${amount}`, currency) : `+${formatMoney(amount, currency)}`;
}

export function rateOfText(rateDate: string): string {
  return `ECB rate of ${formatCalendarDate(rateDate)}`;
}

export const NO_RATE_FOR_DATE = "No exchange rate for this date.";
export const NO_RATE_AVAILABLE = "No exchange rate available.";

// The converted line's parts, or null when there is nothing to show (the same currency).
export function convertedLine(
  figure: ConvertedFigure,
  currency: CurrencyCode,
  sign: AmountSign,
  missingText: string,
): { amount: string; rate: string } | { missing: string } | null {
  if (figure.kind === "same") {
    return null;
  }
  if (figure.kind === "missing") {
    return { missing: missingText };
  }
  return { amount: signedMoney(figure.amount, currency, sign), rate: rateOfText(figure.rateDate) };
}

function listText(codes: readonly string[]): string {
  return codes.length <= 1 ? (codes[0] ?? "") : `${codes.slice(0, -1).join(", ")} and ${codes[codes.length - 1]}`;
}

export const TOTAL_LABEL = "Total of active accounts";

// The Accounts total's note under the figure, or its message when it can't be shown.
export function balanceTotalNote(total: BalanceTotal): string {
  if (total.kind === "missing") {
    if (total.missing.length === 1 && total.since !== null) {
      return `Can't show a total: no exchange rate for ${total.missing[0]} since ${formatCalendarDate(total.since)}.`;
    }
    return `Can't show a total: no recent exchange rate for ${listText(total.missing)}.`;
  }
  return total.rateDate === null
    ? `In ${total.currency}`
    : `In ${total.currency} at ECB rates as of ${formatCalendarDate(total.rateDate)}`;
}

const countFormat = new Intl.NumberFormat("en-US");

// The history totals' note: the rates used, then what was left out. Null when there is nothing to say
// (every entry in the preferred currency).
export function historyTotalsNote(totals: HistoryTotals): string | null {
  const parts: string[] = [];
  if (totals.rateDates !== null) {
    const { first, last } = totals.rateDates;
    parts.push(
      first === last
        ? `In ${totals.currency} at the ECB rate of ${formatCalendarDate(first)}`
        : `In ${totals.currency} at each entry's ECB rate, ${formatCalendarDate(first)} to ${formatCalendarDate(last)}`,
    );
  }
  if (totals.leftOut > 0) {
    parts.push(
      totals.leftOut === 1
        ? "Leaves out 1 entry with no exchange rate."
        : `Leaves out ${countFormat.format(totals.leftOut)} entries with no exchange rate.`,
    );
  }
  if (parts.length === 0) {
    return null;
  }
  // "In SGD at each entry's ECB rate, … to …. Leaves out 3 entries with no exchange rate."
  return parts.join(". ");
}
