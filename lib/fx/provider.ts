import { z } from "zod";

import type { CurrencyCode } from "@/lib/money/currencies";

// The exchange rate provider interface (unit 3.1, invariant 10). Every provider sits behind it, so
// swapping one changes only `getExchangeRateProvider()` in lib/fx/index.ts. Types and pure checks only:
// no network, no secrets, no database. See context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md.

// A rate exactly as the provider published it: a positive decimal string that fits numeric(28, 10),
// at most 18 digits before the point and 10 after. The provider's own digits are kept ("137.0" stays
// "137.0"); it never passes through a `number` (Question C).
export type RateString = string;

const RATE_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,10})?$/;
const ZERO_PATTERN = /^0(?:\.0+)?$/;

export function isRateString(value: string): value is RateString {
  return RATE_PATTERN.test(value) && !ZERO_PATTERN.test(value);
}

export const rateStringSchema = z.string().refine(isRateString);

// One publication: every rate is "1 <base> = <rate> <quote>". `date` is the publication's own date,
// never the date that was asked for. The base itself is never in `rates`; a quote the provider didn't
// publish that day is simply absent.
export interface DailyRates {
  date: string;
  base: CurrencyCode;
  rates: Partial<Record<CurrencyCode, RateString>>;
}

export interface ExchangeRateProvider {
  // Stored with each rate in unit 3.2.
  readonly source: string;
  // The latest publication.
  latest(base: CurrencyCode): Promise<DailyRates>;
  // The publication on or before `date` (YYYY-MM-DD), with its own date.
  onDate(date: string, base: CurrencyCode): Promise<DailyRates>;
  // Publications from `from` to `to` (at most 366 days), oldest first. The first may be earlier than
  // `from` when `from` itself has no publication; none is later than `to`.
  between(from: string, to: string, base: CurrencyCode): Promise<DailyRates[]>;
}

export type FxProviderErrorKind = "network" | "timeout" | "http" | "no-rates" | "invalid";

// The one error a provider throws. Its message holds only the kind and status, never the provider's
// body or the URL, so callers can log it.
export class FxProviderError extends Error {
  readonly kind: FxProviderErrorKind;
  readonly status: number | undefined;

  constructor(kind: FxProviderErrorKind, status?: number) {
    super(status === undefined ? `Exchange rate provider: ${kind}` : `Exchange rate provider: ${kind} (${status})`);
    this.name = "FxProviderError";
    this.kind = kind;
    this.status = status;
  }
}

// --- Calendar dates (YYYY-MM-DD, UTC) ---

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// A real calendar date in the YYYY-MM-DD form (2026-02-30 is refused).
export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false;
  }
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function todayUtc(now: Date): string {
  return now.toISOString().slice(0, 10);
}

// `date` moved by `days` (negative for earlier). Both are calendar dates; no time zone is involved.
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

// How many days `from` to `to` covers, both included.
export function daysCovered(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS) + 1;
}

export const MAX_RANGE_DAYS = 366;

// A provider answers a date with no publication (a weekend or holiday) with the latest one within this
// many days before it.
export const MAX_FALLBACK_DAYS = 14;

// Argument checks shared by every provider. Bad arguments are programming errors, not provider
// failures, so they throw a TypeError before any request.
export function assertRequestDate(date: string, now: Date): void {
  if (!isIsoDate(date)) {
    throw new TypeError("Exchange rate date must be a YYYY-MM-DD calendar date.");
  }
  if (date > todayUtc(now)) {
    throw new TypeError("Exchange rate date must not be in the future (UTC).");
  }
}

export function assertRequestRange(from: string, to: string, now: Date): void {
  assertRequestDate(from, now);
  assertRequestDate(to, now);
  if (from > to) {
    throw new TypeError("Exchange rate range must start on or before its end.");
  }
  if (daysCovered(from, to) > MAX_RANGE_DAYS) {
    throw new TypeError(`Exchange rate range must cover at most ${MAX_RANGE_DAYS} days.`);
  }
}
