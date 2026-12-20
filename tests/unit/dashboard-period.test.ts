import { describe, expect, test } from "vitest";

import {
  clampMonth,
  currentMonth,
  dashboardHref,
  isCurrentPeriod,
  monthBounds,
  monthLabel,
  monthOptions,
  parsePeriod,
  periodName,
  periodPhrase,
  periodRange,
  periodRangeLabel,
  tabHref,
  yearOptions,
} from "@/lib/dashboard/period";

// Unit 5.1, revision 1: the dashboard's periods (a month, a year, All time). See
// context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md, The period, revision 1.

const TODAY = "2026-12-17";
const EARLIEST = "2024-03-03";

describe("parsePeriod", () => {
  test("this month by default", () => {
    expect(parsePeriod({}, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2026-12" });
    expect(parsePeriod({}, TODAY, null)).toEqual({ kind: "month", month: "2026-12" });
  });

  test("a month, a year and All time", () => {
    expect(parsePeriod({ month: "2026-11" }, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2026-11" });
    expect(parsePeriod({ month: "2026-12" }, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2026-12" });
    expect(parsePeriod({ month: "2024-03" }, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2024-03" });
    expect(parsePeriod({ year: "2025" }, TODAY, EARLIEST)).toEqual({ kind: "year", year: 2025 });
    expect(parsePeriod({ year: "2024" }, TODAY, EARLIEST)).toEqual({ kind: "year", year: 2024 });
    expect(parsePeriod({ year: "2026" }, TODAY, EARLIEST)).toEqual({ kind: "year", year: 2026 });
    expect(parsePeriod({ period: "all" }, TODAY, EARLIEST)).toEqual({ kind: "all" });
    expect(parsePeriod({ period: "all" }, TODAY, null)).toEqual({ kind: "all" });
  });

  test("5.1's first addresses still work", () => {
    expect(parsePeriod({ period: "this-month" }, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2026-12" });
    expect(parsePeriod({ period: "last-month" }, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2026-11" });
    expect(parsePeriod({ period: "last-month" }, "2027-01-05", EARLIEST)).toEqual({ kind: "month", month: "2026-12" });
    expect(parsePeriod({ period: "this-year" }, TODAY, EARLIEST)).toEqual({ kind: "year", year: 2026 });
    // Last month before the earliest entry is out of range.
    expect(parsePeriod({ period: "last-month" }, TODAY, "2026-12-02")).toEqual(currentMonth(TODAY));
  });

  test("a month or year outside the earliest entry to today falls back", () => {
    expect(parsePeriod({ month: "2027-01" }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ month: "2024-02" }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ month: "2026-11" }, TODAY, null)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ year: "2027" }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ year: "2023" }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ year: "2025" }, TODAY, null)).toEqual(currentMonth(TODAY));
  });

  test("only future entries: nothing before this month", () => {
    expect(parsePeriod({ month: "2026-11" }, TODAY, "2027-02-01")).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ year: "2026" }, TODAY, "2027-02-01")).toEqual({ kind: "year", year: 2026 });
    expect(parsePeriod({ year: "2027" }, TODAY, "2027-02-01")).toEqual(currentMonth(TODAY));
  });

  test("malformed values fall back", () => {
    for (const month of ["2026-13", "2026-00", "2026-1", "26-11", "2026-11-01", "", "november"]) {
      expect(parsePeriod({ month }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    }
    for (const year of ["26", "2025.0", "+2025", " 2025", "", "twenty"]) {
      expect(parsePeriod({ year }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    }
    for (const period of ["", "ALL", "last-year", "custom"]) {
      expect(parsePeriod({ period }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    }
  });

  test("a repeated parameter, or two kinds at once, falls back", () => {
    expect(parsePeriod({ month: ["2026-11", "2026-10"] }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ year: ["2025"] }, TODAY, EARLIEST)).toEqual({ kind: "year", year: 2025 });
    expect(parsePeriod({ month: "2026-11", year: "2025" }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ month: "2026-11", period: "all" }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    expect(parsePeriod({ year: "2025", period: "all" }, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
  });
});

describe("the month and year dropdowns without JavaScript (?m=&y=)", () => {
  test("a month and a year give that month", () => {
    expect(parsePeriod({ m: "11", y: "2025" }, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2025-11" });
  });

  test("a month outside the range is moved into it, as the dropdowns do", () => {
    expect(parsePeriod({ m: "01", y: "2024" }, TODAY, EARLIEST)).toEqual({ kind: "month", month: "2024-03" });
  });

  test("anything else falls back to this month", () => {
    const bad = [
      { m: "11" },
      { y: "2025" },
      { m: "13", y: "2025" },
      { m: "1", y: "2025" },
      { m: "11", y: "2023" },
      { m: "11", y: "2027" },
      { m: ["11", "10"], y: "2025" },
      { m: "11", y: "2025", period: "all" },
      { m: "11", y: "2025", month: "2025-10" },
    ];
    for (const params of bad) {
      expect(parsePeriod(params, TODAY, EARLIEST)).toEqual(currentMonth(TODAY));
    }
  });
});

describe("periodRange", () => {
  test("the current month and year run to today", () => {
    expect(periodRange({ kind: "month", month: "2026-12" }, TODAY, EARLIEST)).toEqual({ from: "2026-12-01", to: TODAY });
    expect(periodRange({ kind: "year", year: 2026 }, TODAY, EARLIEST)).toEqual({ from: "2026-01-01", to: TODAY });
    expect(periodRange({ kind: "month", month: "2026-03" }, "2026-03-01", null)).toEqual({ from: "2026-03-01", to: "2026-03-01" });
    expect(periodRange({ kind: "month", month: "2026-12" }, "2026-12-31", null)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  test("a past month is whole: 28, 29, 30 and 31 days", () => {
    expect(periodRange({ kind: "month", month: "2026-02" }, TODAY, EARLIEST)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodRange({ kind: "month", month: "2024-02" }, TODAY, EARLIEST)).toEqual({ from: "2024-02-01", to: "2024-02-29" });
    expect(periodRange({ kind: "month", month: "2026-11" }, TODAY, EARLIEST)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodRange({ kind: "month", month: "2025-12" }, TODAY, EARLIEST)).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });

  test("century leap years", () => {
    expect(periodRange({ kind: "month", month: "2100-02" }, "2100-05-01", null)?.to).toBe("2100-02-28");
    expect(periodRange({ kind: "month", month: "2000-02" }, "2000-05-01", null)?.to).toBe("2000-02-29");
  });

  test("a past year is whole", () => {
    expect(periodRange({ kind: "year", year: 2025 }, TODAY, EARLIEST)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });

  test("All time runs from the earliest entry to today, or is null with nothing up to today", () => {
    expect(periodRange({ kind: "all" }, TODAY, EARLIEST)).toEqual({ from: EARLIEST, to: TODAY });
    expect(periodRange({ kind: "all" }, TODAY, TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(periodRange({ kind: "all" }, TODAY, null)).toBeNull();
    expect(periodRange({ kind: "all" }, TODAY, "2027-01-01")).toBeNull();
  });
});

describe("addresses", () => {
  test("dashboardHref", () => {
    expect(dashboardHref({ kind: "month", month: "2026-12" }, TODAY)).toBe("/dashboard");
    expect(dashboardHref({ kind: "month", month: "2026-11" }, TODAY)).toBe("/dashboard?month=2026-11");
    expect(dashboardHref({ kind: "year", year: 2026 }, TODAY)).toBe("/dashboard?year=2026");
    expect(dashboardHref({ kind: "year", year: 2025 }, TODAY)).toBe("/dashboard?year=2025");
    expect(dashboardHref({ kind: "all" }, TODAY)).toBe("/dashboard?period=all");
  });

  test("each tab opens the current month or year, or All time", () => {
    expect(tabHref("month", TODAY)).toBe("/dashboard");
    expect(tabHref("year", TODAY)).toBe("/dashboard?year=2026");
    expect(tabHref("all", TODAY)).toBe("/dashboard?period=all");
  });

  test("every address parses back to its period", () => {
    for (const period of [
      { kind: "month", month: "2026-12" },
      { kind: "month", month: "2025-01" },
      { kind: "year", year: 2024 },
      { kind: "all" },
    ] as const) {
      const query = new URLSearchParams(dashboardHref(period, TODAY).split("?")[1] ?? "");
      expect(parsePeriod(Object.fromEntries(query), TODAY, EARLIEST)).toEqual(period);
    }
  });
});

describe("dropdown options", () => {
  test("the month dropdown lists the months of the shown year that can be picked, January first", () => {
    expect(monthOptions(2026, TODAY, "2026-09-30")).toEqual([
      { value: "09", label: "September" },
      { value: "10", label: "October" },
      { value: "11", label: "November" },
      { value: "12", label: "December" },
    ]);
    // A past year: all twelve. The earliest entry's year: from its month.
    expect(monthOptions(2025, TODAY, EARLIEST).map((option) => option.value)).toEqual([
      "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12",
    ]);
    expect(monthOptions(2024, TODAY, EARLIEST)[0]).toEqual({ value: "03", label: "March" });
    expect(monthOptions(2024, TODAY, EARLIEST)).toHaveLength(10);
  });

  test("never a future month", () => {
    const today = "2026-05-20";
    expect(monthOptions(2026, today, EARLIEST).map((option) => option.value)).toEqual(["01", "02", "03", "04", "05"]);
  });

  test("no entries, entries only this month, or only in the future: just this month and year", () => {
    for (const earliest of [null, "2026-12-01", "2027-03-01"]) {
      expect(monthOptions(2026, TODAY, earliest)).toEqual([{ value: "12", label: "December" }]);
      expect(yearOptions(TODAY, earliest)).toEqual([{ value: "2026", label: "2026" }]);
      expect(monthBounds(TODAY, earliest)).toEqual({ from: "2026-12", to: "2026-12" });
    }
  });

  test("a new year keeps the month, moved into the months that can be picked", () => {
    expect(monthBounds(TODAY, EARLIEST)).toEqual({ from: "2024-03", to: "2026-12" });
    expect(clampMonth("2025-07", TODAY, EARLIEST)).toBe("2025-07");
    expect(clampMonth("2024-01", TODAY, EARLIEST)).toBe("2024-03");
    expect(clampMonth("2027-01", "2026-05-20", EARLIEST)).toBe("2026-05");
  });

  test("years from the earliest entry's to this one, newest first", () => {
    expect(yearOptions(TODAY, EARLIEST).map((option) => option.value)).toEqual(["2026", "2025", "2024"]);
  });
});

describe("wording", () => {
  test("phrases, names and whether the period is still running", () => {
    expect(periodPhrase({ kind: "month", month: "2026-12" }, TODAY)).toBe("this month");
    expect(periodPhrase({ kind: "month", month: "2026-11" }, TODAY)).toBe("in November 2026");
    expect(periodPhrase({ kind: "year", year: 2026 }, TODAY)).toBe("this year");
    expect(periodPhrase({ kind: "year", year: 2025 }, TODAY)).toBe("in 2025");
    expect(periodPhrase({ kind: "all" }, TODAY)).toBe("all time");
    expect(periodName({ kind: "month", month: "2026-01" })).toBe("January 2026");
    expect(periodName({ kind: "year", year: 2025 })).toBe("2025");
    expect(periodName({ kind: "all" })).toBe("All time");
    expect(monthLabel("2024-02")).toBe("February 2024");
    expect(isCurrentPeriod({ kind: "month", month: "2026-12" }, TODAY)).toBe(true);
    expect(isCurrentPeriod({ kind: "month", month: "2026-11" }, TODAY)).toBe(false);
    expect(isCurrentPeriod({ kind: "year", year: 2025 }, TODAY)).toBe(false);
    expect(isCurrentPeriod({ kind: "all" }, TODAY)).toBe(true);
  });

  test("range labels: one day, within a month, across months and years", () => {
    expect(periodRangeLabel({ from: "2026-12-01", to: "2026-12-01" })).toBe("1 Dec 2026");
    expect(periodRangeLabel({ from: "2026-11-01", to: "2026-11-30" })).toBe("1\u2009–\u200930 Nov 2026");
    expect(periodRangeLabel({ from: "2026-01-01", to: "2026-12-17" })).toBe("1 Jan\u2009–\u200917 Dec 2026");
    expect(periodRangeLabel({ from: "2024-03-03", to: "2026-12-17" })).toBe("3 Mar 2024\u2009–\u200917 Dec 2026");
  });
});
