import { describe, expect, test } from "vitest";

import {
  addDays,
  assertRequestDate,
  assertRequestRange,
  daysCovered,
  FxProviderError,
  isIsoDate,
  isRateString,
} from "@/lib/fx/provider";

// The provider interface's pure checks (unit 3.1). See
// context/feature-specs/phase-3/3.1-fx-provider-frankfurter-adapter.md.

describe("isRateString", () => {
  test.each(["1", "1.0", "137.0", "0.83413", "0.0000000001", "999999999999999999.9999999999"])("accepts %s", (v) => {
    expect(isRateString(v)).toBe(true);
  });

  test.each(["0", "0.0", "0.0000000000", "-1", "+1", "01.5", "1.", ".5", "1e5", "1,000", " 1", "1.00000000001", "1000000000000000000", ""])(
    "refuses %j",
    (v) => {
      expect(isRateString(v)).toBe(false);
    },
  );
});

describe("dates", () => {
  test("isIsoDate accepts real calendar dates only", () => {
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-2-1")).toBe(false);
    expect(isIsoDate("2026-12-05T00:00:00Z")).toBe(false);
  });

  test("addDays and daysCovered work on calendar dates", () => {
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-11-28", -14)).toBe("2026-11-14");
    expect(daysCovered("2026-11-21", "2026-11-21")).toBe(1);
    expect(daysCovered("2024-01-01", "2024-12-31")).toBe(366);
  });

  test("request dates may be today in UTC, not tomorrow", () => {
    const now = new Date("2026-12-05T23:30:00.000Z");
    expect(() => assertRequestDate("2026-12-05", now)).not.toThrow();
    expect(() => assertRequestDate("2026-12-06", now)).toThrow(TypeError);
    expect(() => assertRequestRange("2025-12-05", "2026-12-05", now)).not.toThrow();
    expect(() => assertRequestRange("2025-12-04", "2026-12-05", now)).toThrow(TypeError);
  });
});

describe("FxProviderError", () => {
  test("carries a kind and an optional status", () => {
    const error = new FxProviderError("timeout");
    expect(error).toBeInstanceOf(Error);
    expect(error.kind).toBe("timeout");
    expect(error.status).toBeUndefined();
    expect(error.message).toBe("Exchange rate provider: timeout");
  });
});
