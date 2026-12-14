import { describe, expect, test } from "vitest";

import {
  describeSchedule,
  describeScheduleShort,
  followingDueDate,
  indexOnOrAfter,
  lastDateIfNeverPaused,
  nextDueDate,
  nextOnOrAfter,
  occurrence,
  ruleStatus,
  type Schedule,
  upcoming,
} from "@/lib/recurring/schedule";

// The dates a recurring rule falls on (unit 4.1a, Questions A to C): every date from the anchor, the
// month-end and 29 Feb rules, the end date, the limit and "today". See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, The dates a rule falls on.

function schedule(unit: Schedule["unit"], count: number, startsOn: string, endsOn: string | null = null): Schedule {
  return { unit, count, startsOn, endsOn };
}

function dates(s: Schedule, n: number): string[] {
  return Array.from({ length: n }, (_, k) => occurrence(s, k));
}

const NO_PROGRESS = { occurrenceLimit: null, postedCount: 0, lastPostedOn: null };

describe("occurrence", () => {
  test("every week and every 2 weeks cross a year end", () => {
    expect(dates(schedule("week", 1, "2026-12-18"), 4)).toEqual(["2026-12-18", "2026-12-25", "2027-01-01", "2027-01-08"]);
    expect(dates(schedule("week", 2, "2026-12-18"), 3)).toEqual(["2026-12-18", "2027-01-01", "2027-01-15"]);
  });

  test("every 3 days and every 5 weeks (Custom)", () => {
    expect(dates(schedule("day", 3, "2026-12-30"), 3)).toEqual(["2026-12-30", "2027-01-02", "2027-01-05"]);
    expect(dates(schedule("week", 5, "2026-12-01"), 3)).toEqual(["2026-12-01", "2027-01-05", "2027-02-09"]);
  });

  test("every day", () => {
    expect(dates(schedule("day", 1, "2027-02-27"), 3)).toEqual(["2027-02-27", "2027-02-28", "2027-03-01"]);
  });

  test("monthly on the 31st uses the last day of shorter months and never drifts (common year)", () => {
    expect(dates(schedule("month", 1, "2027-01-31"), 5)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
    ]);
  });

  test("monthly on the 31st in a leap year gives 29 Feb", () => {
    expect(dates(schedule("month", 1, "2028-01-31"), 3)).toEqual(["2028-01-31", "2028-02-29", "2028-03-31"]);
  });

  test("monthly on the 28th, 29th and 30th", () => {
    expect(occurrence(schedule("month", 1, "2027-01-28"), 1)).toBe("2027-02-28");
    expect(occurrence(schedule("month", 1, "2027-01-29"), 1)).toBe("2027-02-28");
    expect(occurrence(schedule("month", 1, "2027-01-29"), 2)).toBe("2027-03-29");
    expect(occurrence(schedule("month", 1, "2027-01-30"), 1)).toBe("2027-02-28");
    expect(occurrence(schedule("month", 1, "2027-01-30"), 2)).toBe("2027-03-30");
  });

  test("every 2 months on the 31st", () => {
    expect(dates(schedule("month", 2, "2026-12-31"), 4)).toEqual(["2026-12-31", "2027-02-28", "2027-04-30", "2027-06-30"]);
  });

  test("every 3 months crosses year ends", () => {
    expect(dates(schedule("month", 3, "2026-11-15"), 3)).toEqual(["2026-11-15", "2027-02-15", "2027-05-15"]);
  });

  test("yearly on 29 Feb uses 28 Feb in common years, across four years", () => {
    expect(dates(schedule("year", 1, "2028-02-29"), 5)).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
  });
});

describe("indexOnOrAfter and nextOnOrAfter", () => {
  const monthly = schedule("month", 1, "2027-01-31");

  test("before, on and after a date", () => {
    expect(nextOnOrAfter(monthly, "2026-06-01")).toBe("2027-01-31");
    expect(nextOnOrAfter(monthly, "2027-02-28")).toBe("2027-02-28");
    expect(nextOnOrAfter(monthly, "2027-03-01")).toBe("2027-03-31");
    expect(indexOnOrAfter(monthly, "2027-03-01")).toBe(2);
  });

  test("day-based schedules", () => {
    const weekly = schedule("week", 2, "2026-12-18");
    expect(nextOnOrAfter(weekly, "2026-12-19")).toBe("2027-01-01");
    expect(nextOnOrAfter(weekly, "2027-01-01")).toBe("2027-01-01");
  });

  test("an end date on a date includes it; between dates, the next one is past it", () => {
    expect(nextOnOrAfter(schedule("month", 1, "2027-01-15", "2027-03-15"), "2027-03-01")).toBe("2027-03-15");
    expect(nextOnOrAfter(schedule("month", 1, "2027-01-15", "2027-03-14"), "2027-03-01")).toBeNull();
    expect(nextOnOrAfter(schedule("month", 1, "2027-01-15", "2027-03-15"), "2027-03-16")).toBeNull();
  });
});

describe("upcoming", () => {
  test("gives the count asked for, stopping at the end date", () => {
    expect(upcoming(schedule("week", 1, "2027-01-01"), "2027-01-02", 3)).toEqual(["2027-01-08", "2027-01-15", "2027-01-22"]);
    expect(upcoming(schedule("week", 1, "2027-01-01", "2027-01-10"), "2027-01-01", 3)).toEqual(["2027-01-01", "2027-01-08"]);
  });
});

describe("nextDueDate", () => {
  const monthly = schedule("month", 1, "2027-01-25");

  test("a new rule's next date is its start, or the first date from today", () => {
    expect(nextDueDate(monthly, NO_PROGRESS, "2027-01-20")).toBe("2027-01-25");
    expect(nextDueDate(monthly, NO_PROGRESS, "2027-01-25")).toBe("2027-01-25");
    // Dates before today are skipped (a past start, or a resume after a pause).
    expect(nextDueDate(monthly, NO_PROGRESS, "2027-04-02")).toBe("2027-04-25");
  });

  test("never a date already added", () => {
    expect(nextDueDate(monthly, { occurrenceLimit: null, postedCount: 1, lastPostedOn: "2027-01-25" }, "2027-01-25")).toBe(
      "2027-02-25",
    );
  });

  test("a rule ends at its limit or its end date", () => {
    expect(nextDueDate(monthly, { occurrenceLimit: 3, postedCount: 3, lastPostedOn: "2027-03-25" }, "2027-03-26")).toBeNull();
    expect(nextDueDate(monthly, { occurrenceLimit: 3, postedCount: 2, lastPostedOn: "2027-02-25" }, "2027-02-26")).toBe(
      "2027-03-25",
    );
    expect(nextDueDate(schedule("month", 1, "2027-01-25", "2027-02-01"), NO_PROGRESS, "2027-01-26")).toBeNull();
  });
});

describe("lastDateIfNeverPaused", () => {
  test("counts the entries left from the next date", () => {
    const monthly = schedule("month", 1, "2027-01-31");
    expect(lastDateIfNeverPaused(monthly, { occurrenceLimit: 3, postedCount: 0, lastPostedOn: null }, "2027-01-31")).toBe(
      "2027-03-31",
    );
    expect(lastDateIfNeverPaused(monthly, { occurrenceLimit: 3, postedCount: 1, lastPostedOn: "2027-01-31" }, "2027-02-28")).toBe(
      "2027-03-31",
    );
    expect(lastDateIfNeverPaused(monthly, NO_PROGRESS, "2027-01-31")).toBeNull();
    expect(lastDateIfNeverPaused(monthly, { occurrenceLimit: 3, postedCount: 0, lastPostedOn: null }, null)).toBeNull();
  });
});

describe("describeSchedule", () => {
  test("each kind of repeat", () => {
    expect(describeSchedule(schedule("month", 1, "2027-01-31"))).toBe("Every month on day 31 (the last day in shorter months)");
    expect(describeSchedule(schedule("month", 1, "2027-01-25"))).toBe("Every month on day 25");
    expect(describeSchedule(schedule("month", 3, "2027-01-25"))).toBe("Every 3 months on day 25");
    // 2027-01-01 is a Friday.
    expect(describeSchedule(schedule("week", 2, "2027-01-01"))).toBe("Every 2 weeks on Friday");
    expect(describeSchedule(schedule("week", 1, "2027-01-01"))).toBe("Every week on Friday");
    expect(describeSchedule(schedule("day", 3, "2027-01-01"))).toBe("Every 3 days");
    expect(describeSchedule(schedule("day", 1, "2027-01-01"))).toBe("Every day");
    expect(describeSchedule(schedule("year", 1, "2028-02-29"))).toBe("Every year on 29 Feb (28 Feb in other years)");
    expect(describeSchedule(schedule("year", 1, "2027-12-25"))).toBe("Every year on 25 Dec");
  });

  test("the short form drops the hint", () => {
    expect(describeScheduleShort(schedule("month", 1, "2027-01-31"))).toBe("Every month on day 31");
    expect(describeScheduleShort(schedule("year", 1, "2028-02-29"))).toBe("Every year on 29 Feb");
  });
});

describe("ruleStatus", () => {
  test("paused wins, then ended without a next date", () => {
    expect(ruleStatus({ paused: true, nextDueOn: "2027-01-01" })).toBe("paused");
    expect(ruleStatus({ paused: true, nextDueOn: null })).toBe("paused");
    expect(ruleStatus({ paused: false, nextDueOn: null })).toBe("ended");
    expect(ruleStatus({ paused: false, nextDueOn: "2027-01-01" })).toBe("active");
  });
});

describe("followingDueDate (unit 4.2)", () => {
  const monthly31 = { unit: "month" as const, count: 1, startsOn: "2027-01-31", endsOn: null };

  test("the date after the one just added, through month ends and back (catch-up never jumps to today)", () => {
    const progress = { occurrenceLimit: null, postedCount: 1 };
    expect(followingDueDate(monthly31, { ...progress, lastPostedOn: "2027-01-31" })).toBe("2027-02-28");
    expect(followingDueDate(monthly31, { ...progress, lastPostedOn: "2027-02-28" })).toBe("2027-03-31");
    expect(followingDueDate(monthly31, { ...progress, lastPostedOn: "2027-03-31" })).toBe("2027-04-30");
  });

  test("29 Feb yearly", () => {
    const yearly = { unit: "year" as const, count: 1, startsOn: "2028-02-29", endsOn: null };
    const progress = { occurrenceLimit: null, postedCount: 1 };
    expect(followingDueDate(yearly, { ...progress, lastPostedOn: "2028-02-29" })).toBe("2029-02-28");
    expect(followingDueDate(yearly, { ...progress, lastPostedOn: "2031-02-28" })).toBe("2032-02-29");
  });

  test("null once the end date or the limit is reached", () => {
    const ending = { ...monthly31, endsOn: "2027-03-30" };
    expect(followingDueDate(ending, { occurrenceLimit: null, postedCount: 2, lastPostedOn: "2027-02-28" })).toBeNull();
    expect(followingDueDate(monthly31, { occurrenceLimit: 2, postedCount: 2, lastPostedOn: "2027-02-28" })).toBeNull();
    expect(followingDueDate(monthly31, { occurrenceLimit: 3, postedCount: 2, lastPostedOn: "2027-02-28" })).toBe("2027-03-31");
  });
});
