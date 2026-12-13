import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { getLatestRates, getRateCoverage, getRatesOnOrBefore, saveRates } from "@/lib/db/fx-rates";
import type { DailyRates } from "@/lib/fx/provider";
import type { CurrencyCode } from "@/lib/money/currencies";

// The fx_rates data layer on CI's throwaway Postgres (unit 3.2). The table is shared reference data
// with no owner, so there is no cross-user test; tests/db/rls.test.ts covers RLS. Each test uses its own
// made-up base code (the table checks only the format), so tests and reruns never see each other's rows.
// Raw SQL (pg) only reads rows back and checks the constraints. See
// context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md. Unit 3.3 added the lookups' tests at the end.

vi.mock("server-only", () => ({}));

const client = new Client({ connectionString: process.env.DIRECT_URL });

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const usedBases = new Set<string>();

// A fresh, made-up base code such as "QZK" (never a real currency: real codes don't start with Q).
function freshBase(): CurrencyCode {
  for (;;) {
    const code = `Q${LETTERS[Math.floor(Math.random() * 26)]}${LETTERS[Math.floor(Math.random() * 26)]}`;
    if (!usedBases.has(code)) {
      usedBases.add(code);
      return code as CurrencyCode;
    }
  }
}

function day(base: CurrencyCode, date: string, rates: Partial<Record<CurrencyCode, string>>): DailyRates {
  return { date, base, rates };
}

async function storedRates(base: string) {
  const result = await client.query<{ quote: string; rate_date: string; rate: string; source: string }>(
    `select quote, to_char(rate_date, 'YYYY-MM-DD') as rate_date, rate::text as rate, source
     from fx_rates where base = $1 order by rate_date, quote`,
    [base],
  );
  return result.rows;
}

async function rawInsert(values: { base: string; quote: string; rate: string; source?: string }) {
  await client.query(
    `insert into fx_rates (base, quote, rate_date, rate, source) values ($1, $2, '2026-12-08', $3, $4)`,
    [values.base, values.quote, values.rate, values.source ?? "test"],
  );
}

describe("saveRates and getRateCoverage", () => {
  test("nothing stored gives no coverage", async () => {
    expect(await getRateCoverage(freshBase())).toBeNull();
  });

  test("saves every rate and reports the earliest and latest dates", async () => {
    const base = freshBase();
    const inserted = await saveRates(
      [
        day(base, "2024-12-31", { USD: "1.0389", SGD: "1.4164" }),
        day(base, "2025-01-02", { USD: "1.0321" }),
        day(base, "2026-12-08", { USD: "1.0801", SGD: "1.4012" }),
      ],
      "frankfurter-ecb",
    );
    expect(inserted).toBe(5);
    expect(await getRateCoverage(base)).toEqual({ earliest: "2024-12-31", latest: "2026-12-08" });
    const rows = await storedRates(base);
    expect(rows.map((row) => row.rate_date)).toEqual([
      "2024-12-31",
      "2024-12-31",
      "2025-01-02",
      "2026-12-08",
      "2026-12-08",
    ]);
    expect(rows.every((row) => row.source === "frankfurter-ecb")).toBe(true);
  });

  test("keeps the provider's exact digits", async () => {
    const base = freshBase();
    await saveRates(
      [
        day(base, "2026-12-08", {
          USD: "1.0801",
          JPY: "137.0",
          IDR: "19880.54",
          ISK: "0.000022014",
          KRW: "123456789012345678.0123456789",
          SGD: "0.0000000001",
        }),
      ],
      "test",
    );
    const rates = Object.fromEntries((await storedRates(base)).map((row) => [row.quote, row.rate]));
    expect(rates).toEqual({
      USD: "1.0801000000",
      JPY: "137.0000000000",
      IDR: "19880.5400000000",
      ISK: "0.0000220140",
      KRW: "123456789012345678.0123456789",
      SGD: "0.0000000001",
    });
  });

  test("a second save of a stored day inserts nothing and never changes the stored rate", async () => {
    const base = freshBase();
    expect(await saveRates([day(base, "2026-12-08", { USD: "1.0801" })], "first")).toBe(1);
    expect(await saveRates([day(base, "2026-12-08", { USD: "9.9999", SGD: "1.4012" })], "second")).toBe(1);
    expect(await storedRates(base)).toEqual([
      { quote: "SGD", rate_date: "2026-12-08", rate: "1.4012000000", source: "second" },
      { quote: "USD", rate_date: "2026-12-08", rate: "1.0801000000", source: "first" },
    ]);
  });

  test("an empty save writes nothing", async () => {
    const base = freshBase();
    expect(await saveRates([], "test")).toBe(0);
    expect(await saveRates([day(base, "2026-12-08", {})], "test")).toBe(0);
    expect(await getRateCoverage(base)).toBeNull();
  });

  test("dates don't shift", async () => {
    const base = freshBase();
    await saveRates([day(base, "2025-01-01", { USD: "1" }), day(base, "2025-12-31", { USD: "1" })], "test");
    expect(await getRateCoverage(base)).toEqual({ earliest: "2025-01-01", latest: "2025-12-31" });
  });

  test("coverage is per base", async () => {
    const first = freshBase();
    const second = freshBase();
    await saveRates([day(first, "2026-01-05", { USD: "1" })], "test");
    await saveRates([day(second, "2026-06-01", { USD: "1" })], "test");
    expect(await getRateCoverage(first)).toEqual({ earliest: "2026-01-05", latest: "2026-01-05" });
  });
});

describe("fx_rates constraints", () => {
  test.each([
    ["a zero rate", { quote: "USD", rate: "0" }, "fx_rates_rate_positive"],
    ["a negative rate", { quote: "USD", rate: "-1.5" }, "fx_rates_rate_positive"],
    ["a lower-case quote", { quote: "usd", rate: "1" }, "fx_rates_quote_format"],
    ["a blank source", { quote: "USD", rate: "1", source: "  " }, "fx_rates_source_not_blank"],
  ])("refuses %s", async (_case, values, constraint) => {
    await expect(rawInsert({ base: freshBase(), ...values })).rejects.toMatchObject({ constraint });
  });

  test("refuses a lower-case base", async () => {
    await expect(rawInsert({ base: "eur", quote: "USD", rate: "1" })).rejects.toMatchObject({
      constraint: "fx_rates_base_format",
    });
  });

  test("refuses a quote equal to its base", async () => {
    const base = freshBase();
    await expect(rawInsert({ base, quote: base, rate: "1" })).rejects.toMatchObject({
      constraint: "fx_rates_quote_differs",
    });
  });

  test("refuses a second row for the same base, quote and date", async () => {
    const base = freshBase();
    await rawInsert({ base, quote: "USD", rate: "1" });
    await expect(rawInsert({ base, quote: "USD", rate: "2" })).rejects.toMatchObject({ constraint: "fx_rates_pkey" });
  });
});

describe("the lookups (unit 3.3)", () => {
  async function seedRates(base: CurrencyCode) {
    await saveRates(
      [
        day(base, "2024-12-31", { USD: "1.0389", SGD: "1.4164" }),
        day(base, "2026-11-20", { USD: "1.05", PHP: "61.5" }),
        day(base, "2026-12-04", { USD: "1.0801", SGD: "1.4" }),
        day(base, "2026-12-07", { USD: "1.0802", SGD: "0.000022014" }),
        day(base, "2026-12-09", { USD: "123456789012345678.1234567891" }),
      ],
      "test",
    );
  }

  test("getLatestRates: the newest row per quote, exact digits, with its date", async () => {
    const base = freshBase();
    await seedRates(base);
    const latest = await getLatestRates(base, ["USD", "SGD", "PHP", "JPY"]);
    expect(Object.fromEntries(latest)).toEqual({
      USD: { rate: "123456789012345678.1234567891", rateDate: "2026-12-09" },
      SGD: { rate: "0.0000220140", rateDate: "2026-12-07" },
      PHP: { rate: "61.5000000000", rateDate: "2026-11-20" },
    });
    expect((await getLatestRates(base, [])).size).toBe(0);
  });

  test("getRatesOnOrBefore: the latest row on or before each date, within the window", async () => {
    const base = freshBase();
    await seedRates(base);
    const found = await getRatesOnOrBefore(base, ["USD", "SGD", "PHP"], ["2026-12-06", "2026-12-04", "2024-12-30"], 14);
    expect(Object.fromEntries(found)).toEqual({
      // A Sunday: Friday's rows.
      "USD|2026-12-06": { rate: "1.0801000000", rateDate: "2026-12-04" },
      "SGD|2026-12-06": { rate: "1.4000000000", rateDate: "2026-12-04" },
      // 20 Nov is exactly 14 days before 4 Dec, and 16 days before 6 Dec.
      "PHP|2026-12-04": { rate: "61.5000000000", rateDate: "2026-11-20" },
      "USD|2026-12-04": { rate: "1.0801000000", rateDate: "2026-12-04" },
      "SGD|2026-12-04": { rate: "1.4000000000", rateDate: "2026-12-04" },
    });
  });

  test("getRatesOnOrBefore: a window of 0 days finds only that day's row; the first stored day is found", async () => {
    const base = freshBase();
    await seedRates(base);
    const found = await getRatesOnOrBefore(base, ["USD", "SGD"], ["2026-12-05", "2024-12-31"], 0);
    expect(Object.fromEntries(found)).toEqual({
      "USD|2024-12-31": { rate: "1.0389000000", rateDate: "2024-12-31" },
      "SGD|2024-12-31": { rate: "1.4164000000", rateDate: "2024-12-31" },
    });
    expect((await getRatesOnOrBefore(base, [], ["2026-12-05"], 14)).size).toBe(0);
    expect((await getRatesOnOrBefore(base, ["USD"], [], 14)).size).toBe(0);
  });

  test("another base's rows are never read", async () => {
    const base = freshBase();
    await seedRates(base);
    const other = freshBase();
    expect((await getLatestRates(other, ["USD"])).size).toBe(0);
    expect((await getRatesOnOrBefore(other, ["USD"], ["2026-12-04"], 14)).size).toBe(0);
  });
});
