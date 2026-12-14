import { describe, expect, test } from "vitest";

import { ExactNumber, parseJsonExactNumbers } from "@/lib/fx/exact-json";

// JSON with exact numbers (unit 3.1, Question C). See
// context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md.

const n = (source: string) => new ExactNumber(source);

describe("parseJsonExactNumbers", () => {
  test.each(["1.0801", "0.83413", "137.0", "19880.54", "0.000022014", "1"])("keeps %s exactly", (digits) => {
    expect(parseJsonExactNumbers(`{"rate":${digits}}`)).toEqual({ rate: n(digits) });
  });

  test("keeps digits a float would change", () => {
    expect(parseJsonExactNumbers("[12345678901234567890, 0.30000000000000001]")).toEqual([
      n("12345678901234567890"),
      n("0.30000000000000001"),
    ]);
  });

  test("keeps negative and exponent forms as sent, for the schema to judge", () => {
    expect(parseJsonExactNumbers("[-1.5, 1e5]")).toEqual([n("-1.5"), n("1e5")]);
  });

  test("tells a JSON number from a JSON string", () => {
    const parsed = parseJsonExactNumbers('["1.0", 1.0]') as unknown[];
    expect(parsed[0]).toBe("1.0");
    expect(parsed[1]).toBeInstanceOf(ExactNumber);
  });

  test("leaves strings, booleans, null and nesting untouched", () => {
    expect(parseJsonExactNumbers('{"a":"1.0","b":true,"c":null,"d":[{"e":2.50}]}')).toEqual({
      a: "1.0",
      b: true,
      c: null,
      d: [{ e: n("2.50") }],
    });
  });

  test("throws on invalid JSON", () => {
    expect(() => parseJsonExactNumbers("[1.0,")).toThrow(SyntaxError);
  });
});
