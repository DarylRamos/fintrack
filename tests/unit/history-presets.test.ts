import { describe, expect, test } from "vitest";

import { datePresets, matchPreset } from "@/lib/history/presets";

// The history's Date presets (unit 2.6, Question D), across month and year ends and leap years.

describe("datePresets", () => {
  test("on an ordinary day", () => {
    expect(datePresets("2026-11-15")).toEqual({
      all: { from: null, to: null },
      "this-month": { from: "2026-11-01", to: "2026-11-15" },
      "last-month": { from: "2026-10-01", to: "2026-10-31" },
      "last-3-months": { from: "2026-09-01", to: "2026-11-15" },
      "this-year": { from: "2026-01-01", to: "2026-11-15" },
      "last-year": { from: "2025-01-01", to: "2025-12-31" },
    });
  });

  test("on the 1st and the 31st", () => {
    expect(datePresets("2026-12-01")["this-month"]).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(datePresets("2026-12-01")["last-month"]).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(datePresets("2026-03-31")["last-month"]).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(datePresets("2026-03-31")["last-3-months"]).toEqual({ from: "2026-01-01", to: "2026-03-31" });
  });

  test("on 1 Jan and 31 Dec, across the year", () => {
    const jan = datePresets("2027-01-01");
    expect(jan["last-month"]).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(jan["last-3-months"]).toEqual({ from: "2026-11-01", to: "2027-01-01" });
    expect(jan["this-year"]).toEqual({ from: "2027-01-01", to: "2027-01-01" });
    expect(jan["last-year"]).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(datePresets("2026-12-31")["this-month"]).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(datePresets("2026-02-10")["last-3-months"]).toEqual({ from: "2025-12-01", to: "2026-02-10" });
  });

  test("in a leap year", () => {
    expect(datePresets("2028-03-15")["last-month"]).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(datePresets("2028-02-29")["this-month"]).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("matchPreset", () => {
  const today = "2026-11-15";

  test("names the preset whose dates match", () => {
    expect(matchPreset(null, null, today)).toBe("all");
    expect(matchPreset("2026-11-01", "2026-11-15", today)).toBe("this-month");
    expect(matchPreset("2026-10-01", "2026-10-31", today)).toBe("last-month");
    expect(matchPreset("2026-09-01", "2026-11-15", today)).toBe("last-3-months");
    expect(matchPreset("2026-01-01", "2026-11-15", today)).toBe("this-year");
    expect(matchPreset("2025-01-01", "2025-12-31", today)).toBe("last-year");
  });

  test("anything else is Custom range", () => {
    expect(matchPreset("2026-11-02", "2026-11-15", today)).toBe("custom");
    expect(matchPreset("2026-11-01", null, today)).toBe("custom");
    expect(matchPreset(null, "2026-11-15", today)).toBe("custom");
  });
});
