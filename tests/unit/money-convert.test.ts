import { describe, expect, test } from "vitest";

import { convertAmount, EUR_RATE, isZeroAmount, sumConverted } from "@/lib/money/convert";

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
