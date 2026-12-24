import { describe, expect, test } from "vitest";

import { convertLimit, smallestUnit } from "@/lib/budgets/limits";

// Converting budget limits when the preferred currency changes (unit 6.1, Question C, Alternative). Rates are
// EUR-based: SGD 1.4, JPY 160, USD 1.1, IDR 17000. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Changing the preferred currency.

describe("convertLimit", () => {
  test("SGD to JPY rounds to whole yen", () => {
    // 400 SGD × 160 / 1.4 = 45714.2857…
    expect(convertLimit("400.00", "1.4", "160", "JPY")).toEqual({ ok: true, amount: "45714" });
  });

  test("JPY to SGD has two decimal places", () => {
    // 45714 × 1.4 / 160 = 399.9975 → 400.00
    expect(convertLimit("45714", "160", "1.4", "SGD")).toEqual({ ok: true, amount: "400.00" });
  });

  test("below a cent becomes the smallest unit, never zero", () => {
    // 1 IDR × 1.1 / 17000 = 0.0000647…
    expect(convertLimit("1.00", "17000", "1.1", "USD")).toEqual({ ok: true, amount: "0.01" });
    expect(smallestUnit("JPY")).toBe("1");
  });

  test("a result too large to store is refused", () => {
    expect(convertLimit("999999999999.00", "1.1", "17000", "IDR")).toEqual({ ok: false, reason: "too-large" });
  });

  test("away and back can drift by rounding (accepted)", () => {
    // 1004 × 1.4 / 160 = 8.785 → 8.79; 8.79 × 160 / 1.4 = 1004.57… → 1005.
    expect(convertLimit("1004", "160", "1.4", "SGD")).toEqual({ ok: true, amount: "8.79" });
    expect(convertLimit("8.79", "1.4", "160", "JPY")).toEqual({ ok: true, amount: "1005" });
  });
});
