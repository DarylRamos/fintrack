import type { BalanceTotal, ConvertedFigure } from "@/lib/fx/conversion";
import { formatCalendarDate } from "@/lib/dates";
import { isZeroAmount } from "@/lib/money/convert";
import type { CurrencyCode } from "@/lib/money/currencies";
import { formatMoney } from "@/lib/money/format";

// The wording of converted figures (unit 3.3), kept apart from the components so it is unit-tested
// directly. No hooks or data access. No converted figure names its rate or date: the Profile page's currency
// field says which rates FinTrack uses (the owner's change during 5.3's hand checks). See ui-context.md →
// Money and Data Display.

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

export const NO_RATE_FOR_DATE = "No exchange rate for this date.";
export const NO_RATE_AVAILABLE = "No exchange rate available.";

// The converted line's parts, or null when there is nothing to show (the same currency).
export function convertedLine(
  figure: ConvertedFigure,
  currency: CurrencyCode,
  sign: AmountSign,
  missingText: string,
): { amount: string } | { missing: string } | null {
  if (figure.kind === "same") {
    return null;
  }
  if (figure.kind === "missing") {
    return { missing: missingText };
  }
  return { amount: signedMoney(figure.amount, currency, sign) };
}

function listText(codes: readonly string[]): string {
  return codes.length <= 1 ? (codes[0] ?? "") : `${codes.slice(0, -1).join(", ")} and ${codes[codes.length - 1]}`;
}

export const TOTAL_LABEL = "Total of active accounts";

// The Accounts total's message when it can't be shown; null when there is a total.
export function balanceTotalNote(total: BalanceTotal): string | null {
  if (total.kind === "missing") {
    if (total.missing.length === 1 && total.since !== null) {
      return `Can't show a total: no exchange rate for ${total.missing[0]} since ${formatCalendarDate(total.since)}.`;
    }
    return `Can't show a total: no recent exchange rate for ${listText(total.missing)}.`;
  }
  return null;
}

const countFormat = new Intl.NumberFormat("en-US");

// The note under converted totals (the history's, the dashboard's cards and trend): how many entries had
// no exchange rate and were left out, or null when none were.
export function leftOutNote(leftOut: number): string | null {
  if (leftOut <= 0) {
    return null;
  }
  return leftOut === 1
    ? "Leaves out 1 entry with no exchange rate."
    : `Leaves out ${countFormat.format(leftOut)} entries with no exchange rate.`;
}
