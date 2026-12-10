import { addDays } from "@/lib/fx/provider";
import { rateKey, type RateLookup, type StoredRate } from "@/lib/fx/rates";
import type { CurrencyCode } from "@/lib/money/currencies";

// A fake of the stored-rate lookup (unit 3.3), behaving like lib/db/fx-rates.ts's queries over an in-memory
// table of EUR-based rates: the newest row per quote, and the latest row on or before a date within a
// window. It records its calls, so tests can see what was asked and that nothing was asked at all.

export type RateTable = Partial<Record<CurrencyCode, Record<string, string>>>;

export interface FakeLookup extends RateLookup {
  calls: { kind: "latest" | "onOrBefore"; quotes: CurrencyCode[]; dates?: string[]; maxAgeDays?: number }[];
}

function rowsFor(table: RateTable, quote: CurrencyCode): [string, string][] {
  return Object.entries(table[quote] ?? {}).sort(([a], [b]) => (a < b ? -1 : 1));
}

export function fakeLookup(table: RateTable): FakeLookup {
  const calls: FakeLookup["calls"] = [];
  return {
    calls,
    async latest(quotes) {
      calls.push({ kind: "latest", quotes: [...quotes] });
      const result = new Map<CurrencyCode, StoredRate>();
      for (const quote of quotes) {
        const rows = rowsFor(table, quote);
        const newest = rows[rows.length - 1];
        if (newest) {
          result.set(quote, { rateDate: newest[0], rate: newest[1] });
        }
      }
      return result;
    },
    async onOrBefore(quotes, dates, maxAgeDays) {
      calls.push({ kind: "onOrBefore", quotes: [...quotes], dates: [...dates], maxAgeDays });
      const result = new Map<string, StoredRate>();
      for (const date of dates) {
        const oldest = addDays(date, -maxAgeDays);
        for (const quote of quotes) {
          const found = rowsFor(table, quote)
            .filter(([day]) => day <= date && day >= oldest)
            .pop();
          if (found) {
            result.set(rateKey(quote, date), { rateDate: found[0], rate: found[1] });
          }
        }
      }
      return result;
    },
  };
}

// "Today" in these tests: Thursday 10 Dec 2026, in the afternoon in Singapore (UTC date 2026-12-10).
export const NOW = new Date("2026-12-10T05:00:00.000Z");

// Weekday publications: the newest is yesterday's (Wednesday 9 Dec), as after the 06:00 sync.
export const TABLE: RateTable = {
  USD: {
    "2024-12-31": "1.0389",
    "2026-12-04": "1.05",
    "2026-12-07": "1.06",
    "2026-12-08": "1.07",
    "2026-12-09": "1.08",
  },
  SGD: {
    "2024-12-31": "1.4164",
    "2026-12-04": "1.40",
    "2026-12-07": "1.41",
    // No SGD on 8 Dec: the legs of 8 Dec come from different days.
    "2026-12-09": "1.43",
  },
  // PHP stopped on 20 Nov: older than 14 days by today.
  PHP: { "2026-11-20": "61.5" },
  JPY: { "2026-12-09": "162.5" },
};
