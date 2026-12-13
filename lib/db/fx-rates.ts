import "server-only";

import { z } from "zod";

import { rateStringSchema, type DailyRates } from "@/lib/fx/provider";
import { rateKey, type StoredRate } from "@/lib/fx/rates";
import type { RateCoverage } from "@/lib/fx/sync";
import type { CurrencyCode } from "@/lib/money/currencies";

import { db } from "./client";

// The only code that touches `fx_rates` (unit 3.2): shared reference data with no owner, so no function
// here takes a userId (like health.ts). Only the daily sync writes to it, and it only inserts: a stored
// rate is never changed or deleted (invariant 2). Unit 3.3 added the lookups, which only read; which rate a
// figure uses is lib/fx/rates.ts's rule, not theirs. See context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md
// and 3.3-conversion-consolidated-totals.md.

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

// The lookups' rows, checked with Zod (`$queryRaw` results are external input, code-standards.md). Dates
// come back as text from to_char and rates as numeric's own text, so neither passes through a Date's time
// zone or a float.
const rateRowSchema = z.object({
  quote: z.string().regex(/^[A-Z]{3}$/),
  rate: rateStringSchema,
  rate_date: z.iso.date(),
});

const datedRateRowSchema = rateRowSchema.extend({ day: z.iso.date() });

// The newest stored rate for each of `quotes`, base `base` (one per quote, read from the primary key's
// index). A quote with nothing stored is absent.
export async function getLatestRates(
  base: CurrencyCode,
  quotes: readonly CurrencyCode[],
): Promise<Map<CurrencyCode, StoredRate>> {
  const result = new Map<CurrencyCode, StoredRate>();
  if (quotes.length === 0) {
    return result;
  }
  const rows: unknown = await db.$queryRaw`
    SELECT q.quote, r.rate::text AS rate, to_char(r.rate_date, 'YYYY-MM-DD') AS rate_date
    FROM unnest(${[...quotes]}::text[]) AS q(quote)
    CROSS JOIN LATERAL (
      SELECT f.rate, f.rate_date FROM fx_rates f
      WHERE f.base = ${base}::char(3) AND f.quote = q.quote::char(3)
      ORDER BY f.rate_date DESC
      LIMIT 1
    ) r`;
  for (const row of z.array(rateRowSchema).parse(rows)) {
    result.set(row.quote as CurrencyCode, { rate: row.rate, rateDate: row.rate_date });
  }
  return result;
}

// For each of `dates` and `quotes`: the latest stored rate on or before the date, at most `maxAgeDays`
// before it, keyed by rateKey(quote, date). A pair with none is absent. One query for every pair.
export async function getRatesOnOrBefore(
  base: CurrencyCode,
  quotes: readonly CurrencyCode[],
  dates: readonly string[],
  maxAgeDays: number,
): Promise<Map<string, StoredRate>> {
  const result = new Map<string, StoredRate>();
  if (quotes.length === 0 || dates.length === 0) {
    return result;
  }
  const rows: unknown = await db.$queryRaw`
    SELECT to_char(d.day, 'YYYY-MM-DD') AS day, q.quote, r.rate::text AS rate,
      to_char(r.rate_date, 'YYYY-MM-DD') AS rate_date
    FROM unnest(${[...dates]}::date[]) AS d(day)
    CROSS JOIN unnest(${[...quotes]}::text[]) AS q(quote)
    CROSS JOIN LATERAL (
      SELECT f.rate, f.rate_date FROM fx_rates f
      WHERE f.base = ${base}::char(3) AND f.quote = q.quote::char(3)
        AND f.rate_date <= d.day AND f.rate_date >= d.day - ${maxAgeDays}::int
      ORDER BY f.rate_date DESC
      LIMIT 1
    ) r`;
  for (const row of z.array(datedRateRowSchema).parse(rows)) {
    result.set(rateKey(row.quote, row.day), { rate: row.rate, rateDate: row.rate_date });
  }
  return result;
}
