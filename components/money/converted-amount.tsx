import type { ConvertedFigure } from "@/lib/fx/conversion";
import type { CurrencyCode } from "@/lib/money/currencies";

import { convertedLine, type AmountSign } from "./conversion-text";

// The muted line under an amount in another currency (unit 3.3): "≈ SGD 1,234.50 · ECB rate of 8 Dec 2026",
// or why there is none. Nothing for an amount already in the preferred currency. "≈" is read as "About" by
// screen readers. Shared by an account's and a transaction's own page; no hooks, so it renders on the server
// and in a client view. See context/ui-context.md → Money and Data Display.
export function ConvertedAmount({
  figure,
  currency,
  sign,
  missingText,
}: {
  figure: ConvertedFigure;
  // The preferred currency.
  currency: CurrencyCode;
  sign: AmountSign;
  missingText: string;
}) {
  const line = convertedLine(figure, currency, sign, missingText);
  if (line === null) {
    return null;
  }
  if ("missing" in line) {
    return <p className="text-xs text-ink-muted">{line.missing}</p>;
  }
  return (
    <p className="text-xs text-ink-muted">
      <span aria-hidden="true">≈ </span>
      <span className="sr-only">About </span>
      <span className="font-medium text-ink tabular-nums">{line.amount}</span>
      <span aria-hidden="true"> · </span>
      <span className="sr-only">, </span>
      {line.rate}
    </p>
  );
}
