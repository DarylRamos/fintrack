import { describe, expect, test } from "vitest";

import { APP_TIME_ZONE, todayInAppZone } from "@/lib/recurring/today";

// "Today" in the app's time zone, Asia/Singapore (unit 4.1a, Question D): UTC+8 all year, so midnight there
// is 16:00 UTC the day before.
describe("todayInAppZone", () => {
  test("is Asia/Singapore", () => {
    expect(APP_TIME_ZONE).toBe("Asia/Singapore");
  });

  test("turns over at 16:00 UTC", () => {
    expect(todayInAppZone(new Date("2026-12-12T15:59:59.999Z"))).toBe("2026-12-12");
    expect(todayInAppZone(new Date("2026-12-12T16:00:00.000Z"))).toBe("2026-12-13");
  });

  test("crosses a month end, a leap day and a year end", () => {
    expect(todayInAppZone(new Date("2027-02-28T16:00:00.000Z"))).toBe("2027-03-01");
    expect(todayInAppZone(new Date("2028-02-28T16:00:00.000Z"))).toBe("2028-02-29");
    expect(todayInAppZone(new Date("2026-12-31T16:00:00.000Z"))).toBe("2027-01-01");
  });

  test("the hours a UTC clock gets wrong (00:00 to 08:00 in Singapore)", () => {
    // 07:30 in Singapore on 13 Dec is still 12 Dec in UTC.
    const now = new Date("2026-12-12T23:30:00.000Z");
    expect(now.toISOString().slice(0, 10)).toBe("2026-12-12");
    expect(todayInAppZone(now)).toBe("2026-12-13");
  });
});
