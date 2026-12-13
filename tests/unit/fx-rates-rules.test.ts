import { describe, expect, test } from "vitest";

import { datedConversions, isNoRate, latestConversions, rateKey } from "@/lib/fx/rates";

import { fakeLookup, NOW, TABLE } from "./fx-rate-lookup-fake";

// Unit 3.3: which stored rate a figure uses (Questions B and D). See
// context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md, The rate for a date.

async function onDate(currency: string, date: string, target: "SGD" | "USD" | "EUR" | "JPY" = "SGD") {
  const lookup = fakeLookup(TABLE);
  const result = await datedConversions(lookup, [{ currency, date }], target, NOW);
  return { result: result.get(rateKey(currency, date)), lookup };
}

describe("datedConversions", () => {
  test("the same currency needs no rate and no lookup, whatever the date", async () => {
    const { result, lookup } = await onDate("SGD", "2019-03-01");
    expect(result).toBe("same");
    expect(lookup.calls).toEqual([]);
  });

  test("a weekday uses that day's publication", async () => {
    const { result } = await onDate("USD", "2026-12-07");
    expect(result).toEqual({ fromRate: "1.06", toRate: "1.41", rateDate: "2026-12-07" });
  });

  test("a weekend uses the latest earlier publication", async () => {
    const { result } = await onDate("USD", "2026-12-06");
    expect(result).toEqual({ fromRate: "1.05", toRate: "1.40", rateDate: "2026-12-04" });
  });

  test("asks for publications at most 14 days old, and only for quotes other than EUR", async () => {
    const { lookup } = await onDate("EUR", "2026-12-07");
    expect(lookup.calls).toEqual([{ kind: "onOrBefore", quotes: ["SGD"], dates: ["2026-12-07"], maxAgeDays: 14 }]);
  });

  test("a publication exactly 14 days old is used; one 15 days old is not", async () => {
    expect((await onDate("PHP", "2026-12-04", "EUR")).result).toEqual({
      fromRate: "61.5",
      toRate: "1",
      rateDate: "2026-11-20",
    });
    expect((await onDate("PHP", "2026-12-05", "EUR")).result).toEqual({ missing: "PHP", lastRateDate: null });
  });

  test("today and future dates use the newest publication, looked up as today", async () => {
    const today = await onDate("USD", "2026-12-10");
    expect(today.result).toEqual({ fromRate: "1.08", toRate: "1.43", rateDate: "2026-12-09" });
    const future = await onDate("USD", "2027-06-30");
    expect(future.result).toEqual({ fromRate: "1.08", toRate: "1.43", rateDate: "2026-12-09" });
    expect(future.lookup.calls[0]?.dates).toEqual(["2026-12-10"]);
  });

  test("a future date has no rate once the newest is over 14 days older than today", async () => {
    expect((await onDate("PHP", "2027-01-01", "EUR")).result).toEqual({ missing: "PHP", lastRateDate: null });
  });

  test("legs from different days show the earlier date", async () => {
    // 8 Dec: USD from 8 Dec, SGD from 7 Dec.
    const { result } = await onDate("USD", "2026-12-08");
    expect(result).toEqual({ fromRate: "1.07", toRate: "1.41", rateDate: "2026-12-07" });
  });

  test("EUR on either side has a rate of 1", async () => {
    expect((await onDate("EUR", "2026-12-07")).result).toEqual({ fromRate: "1", toRate: "1.41", rateDate: "2026-12-07" });
    expect((await onDate("SGD", "2026-12-07", "EUR")).result).toEqual({
      fromRate: "1.41",
      toRate: "1",
      rateDate: "2026-12-07",
    });
  });

  test("a date before the first stored publication has no rate", async () => {
    expect((await onDate("USD", "2024-12-30")).result).toEqual({ missing: "USD", lastRateDate: null });
    // 31 Dec 2024, the first publication stored, has one.
    expect((await onDate("USD", "2024-12-31")).result).toEqual({
      fromRate: "1.0389",
      toRate: "1.4164",
      rateDate: "2024-12-31",
    });
  });

  test("names the target as missing when only its leg has no rate", async () => {
    // JPY has only 9 Dec, so 7 Dec has no JPY leg.
    expect((await onDate("USD", "2026-12-07", "JPY")).result).toEqual({ missing: "JPY", lastRateDate: null });
  });

  test("an unsupported code has no rate", async () => {
    expect((await onDate("XYZ", "2026-12-07")).result).toEqual({ missing: "XYZ", lastRateDate: null });
  });

  test("looks every pair up in one call, each date once", async () => {
    const lookup = fakeLookup(TABLE);
    const result = await datedConversions(
      lookup,
      [
        { currency: "USD", date: "2026-12-07" },
        { currency: "JPY", date: "2026-12-07" },
        { currency: "USD", date: "2026-12-09" },
        { currency: "SGD", date: "2026-12-09" },
      ],
      "SGD",
      NOW,
    );
    expect(lookup.calls).toHaveLength(1);
    expect(lookup.calls[0]?.dates).toEqual(["2026-12-07", "2026-12-09"]);
    expect(result.get(rateKey("SGD", "2026-12-09"))).toBe("same");
    expect(isNoRate(result.get(rateKey("JPY", "2026-12-07"))!)).toBe(true);
  });
});

describe("latestConversions", () => {
  test("uses each currency's newest publication", async () => {
    const result = await latestConversions(fakeLookup(TABLE), ["USD", "SGD", "EUR"], "SGD", NOW);
    expect(result.get("USD")).toEqual({ fromRate: "1.08", toRate: "1.43", rateDate: "2026-12-09" });
    expect(result.get("SGD")).toBe("same");
    expect(result.get("EUR")).toEqual({ fromRate: "1", toRate: "1.43", rateDate: "2026-12-09" });
  });

  test("a newest publication over 14 days older than today is no rate, with its date", async () => {
    const result = await latestConversions(fakeLookup(TABLE), ["PHP"], "SGD", NOW);
    expect(result.get("PHP")).toEqual({ missing: "PHP", lastRateDate: "2026-11-20" });
  });

  test("the target's own stale rate is reported as the target", async () => {
    const result = await latestConversions(fakeLookup(TABLE), ["USD"], "PHP", NOW);
    expect(result.get("USD")).toEqual({ missing: "PHP", lastRateDate: "2026-11-20" });
  });

  test("a currency with nothing stored is no rate with no date", async () => {
    const result = await latestConversions(fakeLookup(TABLE), ["CHF"], "SGD", NOW);
    expect(result.get("CHF")).toEqual({ missing: "CHF", lastRateDate: null });
  });

  test("only the preferred currency needs no lookup", async () => {
    const lookup = fakeLookup(TABLE);
    const result = await latestConversions(lookup, ["SGD", "SGD"], "SGD", NOW);
    expect(result.get("SGD")).toBe("same");
    expect(lookup.calls).toEqual([]);
  });
});
