import { describe, expect, test } from "vitest";

import {
  addExact,
  compareAmounts,
  convertAmount,
  EUR_RATE,
  isPositiveAmount,
  isZeroAmount,
  percentText,
  roundExact,
  shareOf,
  subtractAmounts,
  sumConverted,
  sumConvertedExact,
} from "@/lib/money/convert";

// Unit 3.3: exact conversion through two EUR rates, rounded once, half away from zero. See
// context/feature-specs/phase-3/3.3-conversion-consolidated-totals.md, Arithmetic and rounding.

describe("convertAmount", () => {
  test("crosses two EUR rates: USD to SGD is amount × EUR→SGD ÷ EUR→USD", () => {
    // 100 × 1.4 ÷ 1.05 = 133.333…
    expect(convertAmount("100.00", "1.05", "1.4", "SGD")).toBe("133.33");
  });

  test("EUR on either side uses its rate of 1", () => {
    expect(convertAmount("10.00", EUR_RATE, "1.4567", "SGD")).toBe("14.57");
    // 14.57 ÷ 1.4567 = 10.0020…
    expect(convertAmount("14.57", "1.4567", EUR_RATE, "EUR")).toBe("10.00");
  });

  test("rounds to the target's decimal places: none for JPY and KRW", () => {
    // 10 × 162.5 ÷ 1.08 = 1504.629…
    expect(convertAmount("10.00", "1.08", "162.5", "JPY")).toBe("1505");
    expect(convertAmount("1500", "162.5", "1.08", "USD")).toBe("9.97");
    expect(convertAmount("10.00", "1.08", "1500.25", "KRW")).toBe("13891");
  });

  test("keeps every digit of large amounts and long rates", () => {
    // 999,999,999,999.99 ÷ 0.0000000001: far past a float's 15 to 17 digits.
    expect(convertAmount("999999999999.99", "0.0000000001", "1", "EUR")).toBe("9999999999999900000000.00");
    expect(convertAmount("999999999999.99", "1", "123456789012345678.1234567891", "USD")).toBe(
      "123456789012344443555566665643.22",
    );
  });

  test("converts signed amounts, rounding half away from zero", () => {
    expect(convertAmount("-1200.00", "1.05", "1.4", "SGD")).toBe("-1600.00");
    // -0.01 × 1.5 = -0.015 → -0.02
    expect(convertAmount("-0.01", "1", "1.5", "USD")).toBe("-0.02");
  });

  test("never answers -0.00", () => {
    expect(convertAmount("-0.01", "1", "0.1", "USD")).toBe("0.00");
    expect(convertAmount("-1", "1000", "1", "JPY")).toBe("0");
  });

  test("refuses anything but decimal strings, and a zero rate", () => {
    expect(() => convertAmount(12 as unknown as string, "1", "1", "USD")).toThrow(TypeError);
    expect(() => convertAmount("1e5", "1", "1", "USD")).toThrow(TypeError);
    expect(() => convertAmount("", "1", "1", "USD")).toThrow(TypeError);
    expect(() => convertAmount("1.00", "0", "1", "USD")).toThrow(TypeError);
    expect(() => convertAmount("1.00", "0.000", "1", "USD")).toThrow(TypeError);
    expect(() => convertAmount("1.00", "-1.2", "1", "USD")).toThrow(TypeError);
    expect(() => convertAmount("1.00", "1", 1.2 as unknown as string, "USD")).toThrow(TypeError);
    expect(() => convertAmount("1.00", "1", "1.12345678901", "USD")).toThrow(TypeError);
  });

  test("answers a string, never a number", () => {
    expect(typeof convertAmount("1.00", "1", "1", "USD")).toBe("string");
  });
});

describe("sumConverted", () => {
  test("rounds half away from zero, once, at the end", () => {
    expect(sumConverted([{ amount: "2.345" }], "USD")).toBe("2.35");
    expect(sumConverted([{ amount: "-2.345" }], "USD")).toBe("-2.35");
    expect(sumConverted([{ amount: "2.344999" }], "USD")).toBe("2.34");
    expect(sumConverted([{ amount: "0.5" }], "JPY")).toBe("1");
    expect(sumConverted([{ amount: "-0.5" }], "JPY")).toBe("-1");
  });

  test("a sum is rounded once, never a sum of rounded parts", () => {
    // Three rows of 0.005: rounded each, 0.03; the exact sum, 0.015, rounds to 0.02.
    expect(sumConverted([{ amount: "0.005" }, { amount: "0.005" }, { amount: "0.005" }], "USD")).toBe("0.02");
    // Each 1 USD is 1.3333… SGD at 1.05 and 1.4: rounded each, 3.99; exactly, 4.00.
    const third = { amount: "1.00", rates: { fromRate: "1.05", toRate: "1.4" } };
    expect(sumConverted([third, third, third], "SGD")).toBe("4.00");
  });

  test("mixes converted parts and parts already in the currency", () => {
    expect(
      sumConverted(
        [{ amount: "100.00" }, { amount: "50.00", rates: { fromRate: "1.05", toRate: "1.4" } }, { amount: "-14.0000" }],
        "SGD",
      ),
    ).toBe("152.67");
  });

  test("an empty list is zero", () => {
    expect(sumConverted([], "USD")).toBe("0.00");
    expect(sumConverted([], "JPY")).toBe("0");
  });
});

describe("isZeroAmount", () => {
  test("knows zero in any form", () => {
    expect(isZeroAmount("0")).toBe(true);
    expect(isZeroAmount("0.00")).toBe(true);
    expect(isZeroAmount("-0.00")).toBe(true);
    expect(isZeroAmount("0.01")).toBe(false);
    expect(isZeroAmount("10")).toBe(false);
  });
});

// Unit 5.1: the dashboard's Savings, Income minus Expenses as shown.
describe("subtractAmounts", () => {
  test("positive, negative and zero results, never -0", () => {
    expect(subtractAmounts("4210.00", "3118.45", "SGD")).toBe("1091.55");
    expect(subtractAmounts("100.00", "220.50", "SGD")).toBe("-120.50");
    expect(subtractAmounts("12.34", "12.34", "SGD")).toBe("0.00");
    expect(subtractAmounts("0.00", "0.00", "USD")).toBe("0.00");
  });

  test("a 0-decimal currency, and amounts past the input limit, exactly", () => {
    expect(subtractAmounts("1500", "2750", "JPY")).toBe("-1250");
    expect(subtractAmounts("999999999999.99", "0.01", "SGD")).toBe("999999999999.98");
    expect(subtractAmounts("1234567890123456.78", "-1.22", "SGD")).toBe("1234567890123458.00");
  });

  test("refuses a number or a malformed amount", () => {
    expect(() => subtractAmounts(1 as unknown as string, "1.00", "SGD")).toThrow(TypeError);
    expect(() => subtractAmounts("1.00", "1e3", "SGD")).toThrow(TypeError);
  });
});

// Unit 5.2: exact values for the dashboard's charts.
describe("exact values (unit 5.2)", () => {
  test("sumConvertedExact keeps what rounding would drop, and agrees with sumConverted once rounded", () => {
    // 10 USD × 1.43 ÷ 1.08 = 13.240740…
    const parts = [{ amount: "10.00", rates: { fromRate: "1.08", toRate: "1.43" } }, { amount: "0.005" }];
    const exact = sumConvertedExact(parts);
    expect(exact).toMatch(/^13\.24574074074074074\d{3}$/);
    expect(roundExact(exact, "SGD")).toBe(sumConverted(parts, "SGD"));
    expect(sumConvertedExact([])).toBe(`0.${"0".repeat(20)}`);
  });

  test("addExact, roundExact (half away from zero, JPY without decimals, never -0)", () => {
    expect(addExact(["1.005", "2.5"])).toBe(`3.505${"0".repeat(17)}`);
    expect(roundExact("1.005", "SGD")).toBe("1.01");
    expect(roundExact("-1.005", "SGD")).toBe("-1.01");
    expect(roundExact("1499.5", "JPY")).toBe("1500");
    expect(roundExact("-0.001", "SGD")).toBe("0.00");
  });

  test("compareAmounts and isPositiveAmount", () => {
    expect(compareAmounts("10.000000000000000001", "10")).toBe(1);
    expect(compareAmounts("2", "10")).toBe(-1);
    expect(compareAmounts("1.50", "1.5")).toBe(0);
    expect(isPositiveAmount("0.0000001")).toBe(true);
    expect(isPositiveAmount("0")).toBe(false);
    expect(isPositiveAmount("-3")).toBe(false);
  });

  test("shareOf: exact thirds, a zero part, the whole, a zero total", () => {
    expect(shareOf("1", "3")).toBe("0.333333");
    expect(shareOf("2", "3")).toBe("0.666667");
    expect(shareOf("0", "3")).toBe("0.000000");
    expect(shareOf("1500", "1500")).toBe("1.000000");
    expect(shareOf("5", "0")).toBe("0.000000");
    expect(() => shareOf("1", "-1")).toThrow(RangeError);
    // Never a number in, never a number out.
    expect(() => shareOf(1 as unknown as string, "3")).toThrow(TypeError);
    expect(typeof shareOf("1", "3")).toBe("string");
  });

  test("percentText: whole percentages, <1% for slivers, 0% and 100%", () => {
    expect(percentText("0.421875")).toBe("42%");
    expect(percentText("0.425000")).toBe("43%");
    expect(percentText("0.004999")).toBe("<1%");
    expect(percentText("0.005000")).toBe("1%");
    expect(percentText("0.000000")).toBe("0%");
    expect(percentText("1.000000")).toBe("100%");
  });
});
