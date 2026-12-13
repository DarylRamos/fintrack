import { describe, expect, test } from "vitest";

import {
  addDays,
  assertRequestRange,
  FxProviderError,
  type DailyRates,
  type ExchangeRateProvider,
  type RateString,
} from "@/lib/fx/provider";
import {
  FX_BASE,
  FX_HISTORY_START,
  FxSyncError,
  MAX_REQUESTS_PER_RUN,
  syncRates,
  type RateCoverage,
  type RateStore,
} from "@/lib/fx/sync";
import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@/lib/money/currencies";

// The daily sync's plan (unit 3.2), with a fake provider that behaves like the Frankfurter adapter
// (weekday publications, ECB holidays, a range whose first day has none starting with the publication
// before it, the adapter's own argument checks) and a fake store with the table's insert-only rule. See
// context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md.

const TODAY = new Date("2026-12-09T22:00:00.000Z"); // 06:00 on 10 December in Singapore
const QUOTES = SUPPORTED_CURRENCIES.filter((code) => code !== FX_BASE);
const HOLIDAYS = new Set(["2025-01-01", "2025-12-25", "2025-12-26", "2026-01-01", "2026-12-25"]);

// ECB-like publication days from `from` to `to`.
function publicationDays(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T00:00:00.000Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !HOLIDAYS.has(day)) {
      days.push(day);
    }
  }
  return days;
}

function ratesFor(missing: readonly CurrencyCode[] = []): Partial<Record<CurrencyCode, RateString>> {
  return Object.fromEntries(QUOTES.filter((code) => !missing.includes(code)).map((code) => [code, "1.0801"]));
}

interface FakeProviderOptions {
  days?: string[];
  missing?: Record<string, CurrencyCode[]>;
  // Lets a test fail or empty a given call (1-based).
  onCall?: (call: number, from: string, to: string) => void | "empty";
  now?: () => Date;
}

function fakeProvider(options: FakeProviderOptions = {}) {
  const days = options.days ?? publicationDays("2024-12-01", "2026-12-09");
  const now = options.now ?? (() => TODAY);
  const calls: { from: string; to: string; base: string }[] = [];
  const provider: ExchangeRateProvider = {
    source: "fake-ecb",
    latest: () => Promise.reject(new Error("not used")),
    onDate: () => Promise.reject(new Error("not used")),
    async between(from, to, base) {
      // The real adapter's checks: a real range of at most 366 days, never in the future.
      assertRequestRange(from, to, now());
      calls.push({ from, to, base });
      if (options.onCall?.(calls.length, from, to) === "empty") {
        throw new FxProviderError("no-rates");
      }
      // Only when `from` itself has no publication, as Frankfurter does.
      const before = days.includes(from) ? undefined : days.filter((day) => day < from).at(-1);
      const fallback = before && before >= addDays(from, -14) ? [before] : [];
      const inRange = [...fallback, ...days.filter((day) => day >= from && day <= to)];
      if (inRange.length === 0) {
        throw new FxProviderError("no-rates");
      }
      return inRange.map((date): DailyRates => ({ date, base, rates: ratesFor(options.missing?.[date]) }));
    },
  };
  return { provider, calls };
}

function fakeStore(initial: string[] = []) {
  const rows = new Map<string, string>();
  const saved: unknown[] = [];
  const store: RateStore & { rows: Map<string, string>; saved: unknown[]; failSave?: boolean; failCoverage?: boolean } = {
    rows,
    saved,
    async coverage(base): Promise<RateCoverage | null> {
      if (store.failCoverage) {
        throw new Error("connect failed: db.example.internal");
      }
      const dates = [...rows.keys()].filter((key) => key.startsWith(`${base} `)).map((key) => key.split(" ")[2]).sort();
      return dates.length ? { earliest: dates[0], latest: dates[dates.length - 1] } : null;
    },
    async save(publications, source) {
      if (store.failSave) {
        throw new Error("insert failed");
      }
      let count = 0;
      for (const day of publications) {
        for (const [quote, rate] of Object.entries(day.rates)) {
          saved.push(rate);
          const key = `${day.base} ${quote} ${day.date}`;
          if (!rows.has(key)) {
            rows.set(key, `${rate} ${source}`);
            count += 1;
          }
        }
      }
      return count;
    },
  };
  for (const date of initial) {
    for (const quote of QUOTES) {
      rows.set(`${FX_BASE} ${quote} ${date}`, "1.0000 earlier");
    }
  }
  return store;
}

const fixedClock = () => TODAY;

describe("syncRates", () => {
  test("the first run fetches the last 366 days first, then backfills to the floor", async () => {
    const { provider, calls } = fakeProvider();
    const store = fakeStore();
    const result = await syncRates({ provider, store, now: fixedClock });

    expect(calls).toEqual([
      { from: "2025-12-09", to: "2026-12-09", base: "EUR" },
      { from: FX_HISTORY_START, to: "2025-12-08", base: "EUR" },
    ]);
    const stored = publicationDays("2024-12-31", "2026-12-09");
    expect(result).toEqual({
      inserted: stored.length * QUOTES.length,
      requests: 2,
      missingQuotes: 0,
      earliest: "2024-12-31",
      latest: "2026-12-09",
      backfillComplete: true,
    });
    expect(store.rows.size).toBe(stored.length * QUOTES.length);
  });

  test("a repeated run inserts nothing and only re-reads from the latest stored day", async () => {
    const { provider, calls } = fakeProvider();
    const store = fakeStore();
    await syncRates({ provider, store, now: fixedClock });
    calls.length = 0;

    const again = await syncRates({ provider, store, now: fixedClock });
    expect(calls).toEqual([{ from: "2026-12-09", to: "2026-12-09", base: "EUR" }]);
    expect(again.inserted).toBe(0);
    expect(again.backfillComplete).toBe(true);
  });

  test("a normal day adds the new publication with one request", async () => {
    const { provider, calls } = fakeProvider();
    const store = fakeStore(publicationDays("2024-12-31", "2026-12-08"));
    const result = await syncRates({ provider, store, now: fixedClock });

    expect(calls).toEqual([{ from: "2026-12-08", to: "2026-12-09", base: "EUR" }]);
    expect(result.inserted).toBe(QUOTES.length);
    expect(result.latest).toBe("2026-12-09");
  });

  test("a stored day's rows are never replaced", async () => {
    const { provider } = fakeProvider();
    const store = fakeStore(publicationDays("2024-12-31", "2026-12-08"));
    await syncRates({ provider, store, now: fixedClock });
    expect(store.rows.get(`EUR USD 2026-12-08`)).toBe("1.0000 earlier");
    expect(store.rows.get(`EUR USD 2026-12-09`)).toBe("1.0801 fake-ecb");
  });

  test("a weekend run asks again for the last publication and inserts nothing", async () => {
    const saturday = new Date("2026-12-05T22:00:00.000Z");
    const { provider, calls } = fakeProvider({ now: () => saturday });
    const store = fakeStore(publicationDays("2024-12-31", "2026-12-04"));
    const result = await syncRates({ provider, store, now: () => saturday });

    expect(calls).toEqual([{ from: "2026-12-04", to: "2026-12-05", base: "EUR" }]);
    expect(result.inserted).toBe(0);
  });

  test("a gap longer than 366 days is caught up in chunks, oldest first", async () => {
    const { provider, calls } = fakeProvider();
    const store = fakeStore(publicationDays("2024-12-31", "2025-01-03"));
    const result = await syncRates({ provider, store, now: fixedClock });

    expect(calls).toEqual([
      { from: "2025-01-03", to: "2026-01-03", base: "EUR" },
      { from: "2026-01-04", to: "2026-12-09", base: "EUR" },
    ]);
    expect(result.latest).toBe("2026-12-09");
    expect(result.backfillComplete).toBe(true);
  });

  test("the backfill asks for at most 366 days per request, newest chunk first", async () => {
    // A clock far enough ahead that two backward chunks are needed.
    const later = new Date("2027-12-31T22:00:00.000Z");
    const { provider, calls } = fakeProvider({ days: publicationDays("2024-12-01", "2027-12-31"), now: () => later });
    const store = fakeStore(publicationDays("2027-06-01", "2027-12-31"));
    const result = await syncRates({ provider, store, now: () => later });

    expect(calls).toEqual([
      { from: "2027-12-31", to: "2027-12-31", base: "EUR" },
      // 2026-05-31 is a Sunday, so the answer starts on Friday 2026-05-29.
      { from: "2026-05-31", to: "2027-05-31", base: "EUR" },
      { from: "2025-05-28", to: "2026-05-28", base: "EUR" },
      { from: FX_HISTORY_START, to: "2025-05-27", base: "EUR" },
    ]);
    expect(result.earliest).toBe("2024-12-31");
    expect(result.backfillComplete).toBe(true);
  });

  test("stops at the request limit, with the backfill still in progress", async () => {
    const { provider, calls } = fakeProvider();
    const store = fakeStore();
    const result = await syncRates({ provider, store, now: fixedClock, maxRequests: 1 });

    expect(calls).toHaveLength(1);
    expect(result.backfillComplete).toBe(false);
    expect(result.earliest).toBe("2025-12-09");

    // The next run finishes it.
    const next = await syncRates({ provider, store, now: fixedClock, maxRequests: 2 });
    expect(next.backfillComplete).toBe(true);
  });

  test("the default request limit is 10", () => {
    expect(MAX_REQUESTS_PER_RUN).toBe(10);
  });

  test("starts no request after the time budget", async () => {
    let time = TODAY.getTime();
    const clock = () => new Date(time);
    const { provider, calls } = fakeProvider({
      now: clock,
      onCall: () => {
        time += 41_000;
      },
    });
    const result = await syncRates({ provider, store: fakeStore(), now: clock });

    expect(calls).toHaveLength(1);
    expect(result.backfillComplete).toBe(false);
  });

  test("nothing published yet is not a failure", async () => {
    const { provider } = fakeProvider({ days: [] });
    const result = await syncRates({ provider, store: fakeStore(), now: fixedClock });
    expect(result).toEqual({
      inserted: 0,
      requests: 1,
      missingQuotes: 0,
      earliest: null,
      latest: null,
      backfillComplete: false,
    });
  });

  test("a backward chunk with no rates ends the backfill for this run", async () => {
    const { provider, calls } = fakeProvider({ onCall: (call) => (call === 2 ? "empty" : undefined) });
    const result = await syncRates({ provider, store: fakeStore(), now: fixedClock });
    expect(calls).toHaveLength(2);
    expect(result.backfillComplete).toBe(false);
  });

  test("counts missing quotes and stores only what was published", async () => {
    const { provider } = fakeProvider({ missing: { "2026-12-09": ["ISK", "TRY"] } });
    const store = fakeStore(publicationDays("2024-12-31", "2026-12-08"));
    const result = await syncRates({ provider, store, now: fixedClock });

    expect(result.missingQuotes).toBe(2);
    expect(result.inserted).toBe(QUOTES.length - 2);
    expect(store.rows.has("EUR ISK 2026-12-09")).toBe(false);
  });

  test("asks only for EUR, and hands the store strings, never numbers", async () => {
    const { provider, calls } = fakeProvider();
    const store = fakeStore();
    await syncRates({ provider, store, now: fixedClock });
    expect(calls.every((call) => call.base === "EUR")).toBe(true);
    expect(store.saved.length).toBeGreaterThan(0);
    expect(store.saved.every((rate) => typeof rate === "string")).toBe(true);
  });

  test("a provider failure stops the run and keeps what was saved before it", async () => {
    const { provider, calls } = fakeProvider({
      onCall: (call) => {
        if (call === 2) {
          throw new FxProviderError("timeout");
        }
      },
    });
    const store = fakeStore();
    const error = await syncRates({ provider, store, now: fixedClock }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(FxSyncError);
    const failure = error as FxSyncError;
    expect(failure.failure).toBe("provider");
    expect(failure.cause).toBeInstanceOf(FxProviderError);
    expect(failure.progress.requests).toBe(2);
    expect(failure.progress.inserted).toBe(store.rows.size);
    expect(store.rows.size).toBeGreaterThan(0);
    expect(failure.message).not.toContain("timeout");
    expect(calls).toHaveLength(2);
  });

  test("a store failure is a database failure", async () => {
    const store = fakeStore();
    store.failSave = true;
    const error = await syncRates({ provider: fakeProvider().provider, store, now: fixedClock }).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(FxSyncError);
    expect((error as FxSyncError).failure).toBe("database");
  });

  test("a coverage read failure is a database failure, before any request", async () => {
    const { provider, calls } = fakeProvider();
    const store = fakeStore();
    store.failCoverage = true;
    const error = await syncRates({ provider, store, now: fixedClock }).catch((caught: unknown) => caught);
    expect((error as FxSyncError).failure).toBe("database");
    expect((error as FxSyncError).message).not.toContain("db.example.internal");
    expect(calls).toHaveLength(0);
  });

  test("any other error is unexpected", async () => {
    const { provider } = fakeProvider({
      onCall: () => {
        throw new TypeError("bad argument");
      },
    });
    const error = await syncRates({ provider, store: fakeStore(), now: fixedClock }).catch((caught: unknown) => caught);
    expect((error as FxSyncError).failure).toBe("unexpected");
  });
});
