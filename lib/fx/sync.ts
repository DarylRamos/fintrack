import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@/lib/money/currencies";

import {
  addDays,
  FxProviderError,
  MAX_RANGE_DAYS,
  todayUtc,
  type DailyRates,
  type ExchangeRateProvider,
} from "./provider";

// The daily exchange rate sync (unit 3.2), run by POST /api/cron/fx-rates. It catches up forwards from
// the latest stored publication to today, then backfills older rates, newest first, down to
// FX_HISTORY_START. It only inserts, so a repeated, concurrent or skipped run is harmless: the next one
// catches up (the adapter never retries; this job is the retry). Its provider, store and clock are passed
// in, so it holds no server code and tests run it with fakes. See
// context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md.

// The ECB's own figures (unit 3.1, Question B); 3.3 crosses two of them for any other pair.
export const FX_BASE: CurrencyCode = "EUR";

// How far back rates go (Question A, owner's answer of 2026-12-09). Entries dated earlier have no rate.
export const FX_HISTORY_START = "2025-01-01";

// Per run: at most this many provider requests, and none started after this long. The route allows 60
// seconds (`maxDuration`).
export const MAX_REQUESTS_PER_RUN = 10;
export const RUN_TIME_BUDGET_MS = 40_000;

export interface RateCoverage {
  earliest: string;
  latest: string;
}

export interface RateStore {
  coverage(base: CurrencyCode): Promise<RateCoverage | null>;
  // Inserts the publications' rates, skipping any already stored; returns how many were new.
  save(publications: readonly DailyRates[], source: string): Promise<number>;
}

export interface SyncOptions {
  provider: ExchangeRateProvider;
  store: RateStore;
  now: () => Date;
  maxRequests?: number;
  budgetMs?: number;
}

// Counts and dates of public reference data only.
export interface SyncResult {
  inserted: number;
  requests: number;
  // Quotes absent from the publications read this run (nothing is recorded for them, Question C).
  missingQuotes: number;
  earliest: string | null;
  latest: string | null;
  backfillComplete: boolean;
}

export type SyncFailure = "provider" | "database" | "unexpected";

// Why a run stopped, with what it had done before. Rows saved before the failure stay saved. Its message
// holds only the failure's kind; `cause` is the original error, for the route to log by name.
export class FxSyncError extends Error {
  readonly failure: SyncFailure;
  readonly progress: SyncResult;

  constructor(failure: SyncFailure, progress: SyncResult, cause: unknown) {
    super(`Exchange rate sync failed: ${failure}`, { cause });
    this.name = "FxSyncError";
    this.failure = failure;
    this.progress = progress;
  }
}

const QUOTES_PER_DAY = SUPPORTED_CURRENCIES.length - 1;

function earlier(a: string, b: string): string {
  return a < b ? a : b;
}

function later(a: string, b: string): string {
  return a > b ? a : b;
}

export async function syncRates(options: SyncOptions): Promise<SyncResult> {
  const { provider, store, now } = options;
  const maxRequests = options.maxRequests ?? MAX_REQUESTS_PER_RUN;
  const budgetMs = options.budgetMs ?? RUN_TIME_BUDGET_MS;
  const startedAt = now().getTime();
  const today = todayUtc(now());

  let coverage: RateCoverage | null = null;
  let inserted = 0;
  let requests = 0;
  let missingQuotes = 0;

  const progress = (): SyncResult => ({
    inserted,
    requests,
    missingQuotes,
    earliest: coverage?.earliest ?? null,
    latest: coverage?.latest ?? null,
    backfillComplete: coverage !== null && coverage.earliest <= FX_HISTORY_START,
  });

  const canRequest = () => requests < maxRequests && now().getTime() - startedAt < budgetMs;

  // One range: fetched, saved, and the coverage widened. Null when the provider has nothing for it.
  async function fetchAndSave(from: string, to: string): Promise<DailyRates[] | null> {
    requests += 1;
    let publications: DailyRates[];
    try {
      publications = await provider.between(from, to, FX_BASE);
    } catch (error) {
      if (error instanceof FxProviderError && error.kind === "no-rates") {
        return null;
      }
      throw new FxSyncError(error instanceof FxProviderError ? "provider" : "unexpected", progress(), error);
    }
    if (publications.length === 0) {
      return null;
    }
    for (const day of publications) {
      missingQuotes += QUOTES_PER_DAY - Object.keys(day.rates).length;
    }
    try {
      inserted += await store.save(publications, provider.source);
    } catch (error) {
      throw new FxSyncError("database", progress(), error);
    }
    const first = publications[0].date;
    const last = publications[publications.length - 1].date;
    coverage = coverage
      ? { earliest: earlier(coverage.earliest, first), latest: later(coverage.latest, last) }
      : { earliest: first, latest: last };
    return publications;
  }

  try {
    coverage = await store.coverage(FX_BASE);
  } catch (error) {
    throw new FxSyncError("database", progress(), error);
  }

  // 1. Forwards: from the latest stored day itself (re-reading it fills a quote missing last time and
  // changes no stored row), or the last 366 days on the first run, so recent rates arrive first.
  let from = coverage ? coverage.latest : addDays(today, -(MAX_RANGE_DAYS - 1));
  while (from <= today && canRequest()) {
    const to = earlier(today, addDays(from, MAX_RANGE_DAYS - 1));
    await fetchAndSave(from, to);
    from = addDays(to, 1);
  }

  // 2. Backwards, newest chunk first, until the earliest stored day is on or before the floor. The
  // provider answers a range whose first day has no publication with the one before it, so the last
  // chunk reaches past the floor. A chunk that moves nothing stops the backfill for this run.
  while (coverage !== null && coverage.earliest > FX_HISTORY_START && canRequest()) {
    const before: string = coverage.earliest;
    const to = addDays(before, -1);
    const start = later(FX_HISTORY_START, addDays(before, -MAX_RANGE_DAYS));
    const publications = await fetchAndSave(start, to);
    if (publications === null || (coverage as RateCoverage).earliest >= before) {
      break;
    }
  }

  return progress();
}
