import "server-only";

import type { DailyRates } from "@/lib/fx/provider";
import type { RateCoverage } from "@/lib/fx/sync";
import type { CurrencyCode } from "@/lib/money/currencies";

import { db } from "./client";

// The only code that touches `fx_rates` (unit 3.2): shared reference data with no owner, so no function
// here takes a userId (like health.ts). Only the daily sync writes to it, and it only inserts: a stored
// rate is never changed or deleted (invariant 2). Unit 3.3 adds the lookups. See
// context/feature-specs/3.2-daily-fx-rate-sync.md.

function toDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function fromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// The earliest and latest stored publication dates for `base`, or null when none is stored.
export async function getRateCoverage(base: CurrencyCode): Promise<RateCoverage | null> {
  const result = await db.fxRate.aggregate({
    where: { base },
    _min: { rateDate: true },
    _max: { rateDate: true },
  });
  const earliest = result._min.rateDate;
  const latest = result._max.rateDate;
  return earliest && latest ? { earliest: fromDate(earliest), latest: fromDate(latest) } : null;
}

// Inserts every rate of `publications` and returns how many rows were new. A rate for a stored day is
// skipped (ON CONFLICT DO NOTHING), never updated, so a repeated or concurrent run changes nothing.
// Rates go in as their exact decimal text, which Prisma passes to numeric with no float on the way.
export async function saveRates(publications: readonly DailyRates[], source: string): Promise<number> {
  const rows = publications.flatMap((day) =>
    Object.entries(day.rates).flatMap(([quote, rate]) =>
      rate === undefined ? [] : [{ base: day.base, quote, rateDate: toDate(day.date), rate, source }],
    ),
  );
  if (rows.length === 0) {
    return 0;
  }
  const result = await db.fxRate.createMany({ data: rows, skipDuplicates: true });
  return result.count;
}
