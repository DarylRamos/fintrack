import { addDays, MAX_FALLBACK_DAYS, todayUtc, type RateString } from "@/lib/fx/provider";
import { FX_BASE } from "@/lib/fx/sync";
import { EUR_RATE } from "@/lib/money/convert";
import { isSupportedCurrency, type CurrencyCode } from "@/lib/money/currencies";

// Which stored rate a converted figure uses (unit 3.3, Questions B and D). The one place that decides it,
// so every page, and later the dashboard, budgets and reports, apply the same rules:
//
// 1. The same currency needs no rate, no lookup and no rate date, whatever the date.
// 2. Each leg (EUR→X, EUR→Y; EUR itself is exactly 1) is the latest publication on or before the date, at
//    most MAX_FALLBACK_DAYS (14) older than it.
// 3. A date after today (a future-dated entry) is looked up as today, so the newest rate covers today and the
//    future only while it is at most 14 days old; a sync that stops for longer shows as "no rate".
// 4. The rate date shown is the publication used; if the two legs differ, the earlier of the two.
// 5. Otherwise there is no rate (Question C): before the first stored publication, or in a long gap.
//
// The lookup is passed in (the real one reads `fx_rates` through lib/db/fx-rates.ts, wired in
// lib/fx/index.ts), so this module holds no server code and its tests use a fake. "Today" is the UTC date,
// as for the daily sync. See context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md, The rate for a date.

// A stored EUR-based rate and its publication date.
export interface StoredRate {
  rate: RateString;
  rateDate: string;
}

export interface RateLookup {
  // The newest stored publication for each quote (one with none stored is absent).
  latest(quotes: readonly CurrencyCode[]): Promise<Map<CurrencyCode, StoredRate>>;
  // For each date and quote: the latest publication on or before the date and at most `maxAgeDays` before
  // it, keyed by `rateKey(quote, date)` (absent when there is none).
  onOrBefore(
    quotes: readonly CurrencyCode[],
    dates: readonly string[],
    maxAgeDays: number,
  ): Promise<Map<string, StoredRate>>;
}

export function rateKey(currency: string, date: string): string {
  return `${currency}|${date}`;
}

// How to convert one currency into the target: the two EUR legs and the date shown beside the figure.
export interface Conversion {
  fromRate: string;
  toRate: string;
  rateDate: string;
}

// No usable rate. `currency` is the leg that has none (the entry's currency or the target), and
// `lastRateDate` is its newest stored publication, if any (only known for the latest rate).
export interface NoRate {
  missing: string;
  lastRateDate: string | null;
}

export type ConversionResult = Conversion | NoRate | "same";

export function isNoRate(result: ConversionResult): result is NoRate {
  return result !== "same" && "missing" in result;
}

type Leg = { rate: string; rateDate: string | null };

const EUR_LEG: Leg = { rate: EUR_RATE, rateDate: null };

// The quotes to look up for these currencies: every supported one but EUR, without repeats.
function quotesFor(currencies: Iterable<string>): CurrencyCode[] {
  const quotes = new Set<CurrencyCode>();
  for (const currency of currencies) {
    if (isSupportedCurrency(currency) && currency !== FX_BASE) {
      quotes.add(currency);
    }
  }
  return [...quotes];
}

function combine(
  from: string,
  fromLeg: Leg | undefined,
  to: CurrencyCode,
  toLeg: Leg | undefined,
  lastRateDate: (currency: string) => string | null,
): Conversion | NoRate {
  if (!fromLeg) {
    return { missing: from, lastRateDate: lastRateDate(from) };
  }
  if (!toLeg) {
    return { missing: to, lastRateDate: lastRateDate(to) };
  }
  const dates = [fromLeg.rateDate, toLeg.rateDate].filter((date): date is string => date !== null);
  // Two different currencies, so at least one leg isn't EUR and has a date.
  const rateDate = dates.reduce((earliest, date) => (date < earliest ? date : earliest));
  return { fromRate: fromLeg.rate, toRate: toLeg.rate, rateDate };
}

// Each currency converted into `target` at the latest usable rate (a balance's value now): keyed by currency.
export async function latestConversions(
  lookup: RateLookup,
  currencies: readonly string[],
  target: CurrencyCode,
  now: Date,
): Promise<Map<string, ConversionResult>> {
  const result = new Map<string, ConversionResult>();
  const needed = [...new Set(currencies)].filter((currency) => currency !== target);
  for (const currency of currencies) {
    if (currency === target) {
      result.set(currency, "same");
    }
  }
  if (needed.length === 0) {
    return result;
  }
  const stored = await lookup.latest(quotesFor([...needed, target]));
  const oldestAllowed = addDays(todayUtc(now), -MAX_FALLBACK_DAYS);
  const leg = (currency: string): Leg | undefined => {
    if (currency === FX_BASE) {
      return EUR_LEG;
    }
    const rate = isSupportedCurrency(currency) ? stored.get(currency) : undefined;
    return rate && rate.rateDate >= oldestAllowed ? rate : undefined;
  };
  const lastRateDate = (currency: string): string | null =>
    isSupportedCurrency(currency) ? (stored.get(currency)?.rateDate ?? null) : null;
  for (const currency of needed) {
    result.set(currency, combine(currency, leg(currency), target, leg(target), lastRateDate));
  }
  return result;
}

// Entries converted into `target` at their own dates' rates: keyed by `rateKey(currency, date)`.
export async function datedConversions(
  lookup: RateLookup,
  entries: readonly { currency: string; date: string }[],
  target: CurrencyCode,
  now: Date,
): Promise<Map<string, ConversionResult>> {
  const result = new Map<string, ConversionResult>();
  const today = todayUtc(now);
  const lookupDate = (date: string) => (date > today ? today : date);
  const needed = entries.filter((entry) => entry.currency !== target);
  for (const entry of entries) {
    if (entry.currency === target) {
      result.set(rateKey(entry.currency, entry.date), "same");
    }
  }
  if (needed.length === 0) {
    return result;
  }
  const dates = [...new Set(needed.map((entry) => lookupDate(entry.date)))];
  const stored = await lookup.onOrBefore(
    quotesFor([...needed.map((entry) => entry.currency), target]),
    dates,
    MAX_FALLBACK_DAYS,
  );
  const leg = (currency: string, date: string): Leg | undefined => {
    if (currency === FX_BASE) {
      return EUR_LEG;
    }
    return isSupportedCurrency(currency) ? stored.get(rateKey(currency, date)) : undefined;
  };
  for (const entry of needed) {
    const date = lookupDate(entry.date);
    result.set(
      rateKey(entry.currency, entry.date),
      combine(entry.currency, leg(entry.currency, date), target, leg(target, date), () => null),
    );
  }
  return result;
}
