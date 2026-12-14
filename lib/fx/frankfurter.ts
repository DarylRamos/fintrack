import "server-only";

import { z } from "zod";

import { isSupportedCurrency, SUPPORTED_CURRENCIES, type CurrencyCode } from "@/lib/money/currencies";

import { ExactNumber, parseJsonExactNumbers } from "./exact-json";
import {
  addDays,
  assertRequestDate,
  assertRequestRange,
  FxProviderError,
  isIsoDate,
  isRateString,
  MAX_FALLBACK_DAYS,
  todayUtc,
  type DailyRates,
  type ExchangeRateProvider,
  type RateString,
} from "./provider";

// The Frankfurter adapter (unit 3.1): Frankfurter's v2 API with the European Central Bank as the only
// source (Question A), so rates are the ECB's published digits, one date per publication, weekdays
// only and never revised. Every answer is checked before use; anything unexpected is refused, never
// repaired. Requests hold only dates and currency codes, never user data. Errors carry only a kind and
// a status. See context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md.

export const FRANKFURTER_RATES_URL = "https://api.frankfurter.dev/v2/rates";
export const FRANKFURTER_SOURCE = "frankfurter-ecb";

const DEFAULT_TIMEOUT_MS = 10_000;

// A 366-day range is about 470 KB (checked 2026-12-05).
export const MAX_RESPONSE_CHARS = 2 * 1024 * 1024;

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface FrankfurterOptions {
  fetch: FetchLike;
  // For tests: the clock (UTC dates) and the timeout.
  now?: () => Date;
  timeoutMs?: number;
}

// Numbers arrive as `ExactNumber`s holding their exact text (lib/fx/exact-json.ts): `rate` must be a
// JSON number, and leaves this schema as its digits.
const rowSchema = z.object({
  date: z.string().refine(isIsoDate),
  base: z.string(),
  quote: z.string().regex(/^[A-Z]{3}$/),
  rate: z
    .instanceof(ExactNumber)
    .transform((rate) => rate.source)
    .refine(isRateString),
});

const bodySchema = z.array(rowSchema);

type Row = z.infer<typeof rowSchema>;

function invalid(): FxProviderError {
  return new FxProviderError("invalid");
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

function quotesFor(base: CurrencyCode): string {
  return SUPPORTED_CURRENCIES.filter((code) => code !== base).join(",");
}

// Groups checked rows into publications, oldest first. Refuses a wrong base and duplicates; drops the
// base's own row and quotes FinTrack doesn't offer.
function toPublications(rows: Row[], base: CurrencyCode): DailyRates[] {
  const byDate = new Map<string, Partial<Record<CurrencyCode, RateString>>>();
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.base !== base) {
      throw invalid();
    }
    const key = `${row.date} ${row.quote}`;
    if (seen.has(key)) {
      throw invalid();
    }
    seen.add(key);
    if (row.quote === base || !isSupportedCurrency(row.quote)) {
      continue;
    }
    const rates = byDate.get(row.date) ?? {};
    rates[row.quote] = row.rate;
    byDate.set(row.date, rates);
  }
  return [...byDate.keys()].sort().map((date) => ({ date, base, rates: byDate.get(date) ?? {} }));
}

export function createFrankfurterProvider(options: FrankfurterOptions): ExchangeRateProvider {
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request(base: CurrencyCode, params: Record<string, string>): Promise<DailyRates[]> {
    const url = new URL(FRANKFURTER_RATES_URL);
    url.searchParams.set("base", base);
    url.searchParams.set("providers", "ecb");
    url.searchParams.set("quotes", quotesFor(base));
    for (const [name, value] of Object.entries(params)) {
      url.searchParams.set(name, value);
    }

    const signal = AbortSignal.timeout(timeoutMs);
    let text: string;
    try {
      const response = await options.fetch(url.toString(), {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        redirect: "error",
        signal,
      });
      if (response.status === 404) {
        throw new FxProviderError("no-rates", 404);
      }
      if (response.status !== 200) {
        throw new FxProviderError("http", response.status);
      }
      const length = Number(response.headers.get("content-length") ?? "0");
      if (length > MAX_RESPONSE_CHARS) {
        throw invalid();
      }
      text = await response.text();
    } catch (error) {
      if (error instanceof FxProviderError) {
        throw error;
      }
      throw new FxProviderError(signal.aborted || isTimeout(error) ? "timeout" : "network");
    }
    if (text.length > MAX_RESPONSE_CHARS) {
      throw invalid();
    }

    let body: unknown;
    try {
      body = parseJsonExactNumbers(text);
    } catch {
      throw invalid();
    }
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      throw invalid();
    }
    const publications = toPublications(parsed.data, base);
    // An empty answer (before 1999, a future date) or one with no supported quote. A day only exists
    // in `publications` once it has a supported quote.
    if (publications.length === 0) {
      throw new FxProviderError("no-rates");
    }
    return publications;
  }

  function single(publications: DailyRates[]): DailyRates {
    if (publications.length !== 1) {
      throw invalid();
    }
    return publications[0];
  }

  return {
    source: FRANKFURTER_SOURCE,

    async latest(base) {
      const day = single(await request(base, {}));
      if (day.date > todayUtc(now())) {
        throw invalid();
      }
      return day;
    },

    async onDate(date, base) {
      assertRequestDate(date, now());
      const day = single(await request(base, { date }));
      if (day.date > date || day.date < addDays(date, -MAX_FALLBACK_DAYS)) {
        throw invalid();
      }
      return day;
    },

    async between(from, to, base) {
      assertRequestRange(from, to, now());
      const days = await request(base, { from, to });
      const earlier = days.filter((day) => day.date < from);
      if (earlier.length > 1 || days.some((day) => day.date > to)) {
        throw invalid();
      }
      if (earlier.length === 1 && earlier[0].date < addDays(from, -MAX_FALLBACK_DAYS)) {
        throw invalid();
      }
      return days;
    },
  };
}
