import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import { transactionSchema } from "@/lib/validation/transaction";

import {
  COUNT_MESSAGE,
  END_BEFORE_START_MESSAGE,
  END_DATE_MESSAGE,
  END_TOO_LATE_MESSAGE,
  LIMIT_MESSAGE,
  makeRuleSchema,
  newRuleSchema,
  newTransactionSchema,
  REPEAT_FROM_TODAY_MESSAGE,
  REPEAT_LIMIT_MESSAGE,
  ruleUpdateSchema,
  START_FROM_TODAY_MESSAGE,
  START_TOO_LATE_MESSAGE,
  wholeNumber,
  YEARLY_COUNT_MESSAGE,
} from "@/lib/validation/recurring";

// A recurring rule's fields (unit 4.1a): a transaction's fields, the start (today to a year ahead, Question
// E), the repeat (presets and Custom, Question A) and the end (Question C). "Today" is in Asia/Singapore
// (Question D): the clock is set to 10 Jan 2027, 04:00 UTC (12:00 in Singapore).

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

const valid = {
  type: "expense",
  amount: "1,800.5",
  currency: "SGD",
  accountId: ACCOUNT,
  categoryId: "",
  description: " Rent ",
  startsOn: "2027-01-10",
  unit: "month",
  count: "1",
  endsKind: "never",
  endsOn: "",
  endsAfter: "",
};

function errors(result: { success: boolean; error?: z.ZodError }): Record<string, string[] | undefined> {
  return result.error ? z.flattenError(result.error).fieldErrors : {};
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T04:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("newRuleSchema", () => {
  test("a valid rule, normalized", () => {
    const result = newRuleSchema.safeParse(valid);
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      type: "expense",
      amount: "1800.50",
      currency: "SGD",
      accountId: ACCOUNT,
      categoryId: null,
      description: "Rent",
      startsOn: "2027-01-10",
      unit: "month",
      count: 1,
      endsKind: "never",
      endsOn: null,
      endsAfter: null,
    });
  });

  test("accepts its own output (the form sends parsed values)", () => {
    for (const input of [
      valid,
      { ...valid, endsKind: "on", endsOn: "2027-12-31" },
      { ...valid, endsKind: "after", endsAfter: "12" },
      { ...valid, unit: "day", count: "3" },
    ]) {
      const once = newRuleSchema.parse(input);
      expect(newRuleSchema.parse(once)).toEqual(once);
    }
  });

  test("keeps only the chosen end", () => {
    expect(newRuleSchema.parse({ ...valid, endsKind: "on", endsOn: "2027-12-31", endsAfter: "5" })).toMatchObject({
      endsOn: "2027-12-31",
      endsAfter: null,
    });
    expect(newRuleSchema.parse({ ...valid, endsKind: "after", endsOn: "2027-12-31", endsAfter: " 5 " })).toMatchObject({
      endsOn: null,
      endsAfter: 5,
    });
  });

  test("the start is today (in Singapore) to a year ahead", () => {
    expect(errors(newRuleSchema.safeParse({ ...valid, startsOn: "2027-01-09" })).startsOn).toEqual([START_FROM_TODAY_MESSAGE]);
    expect(newRuleSchema.safeParse({ ...valid, startsOn: "2028-01-10" }).success).toBe(true);
    expect(errors(newRuleSchema.safeParse({ ...valid, startsOn: "2028-01-11" })).startsOn).toEqual([START_TOO_LATE_MESSAGE]);
    expect(errors(newRuleSchema.safeParse({ ...valid, startsOn: "2027-02-30" })).startsOn).toEqual(["Enter a date."]);
  });

  test("today follows Singapore, not UTC", () => {
    // 23:30 UTC on 10 Jan is 07:30 on 11 Jan in Singapore: 10 Jan is now yesterday.
    vi.setSystemTime(new Date("2027-01-10T23:30:00.000Z"));
    expect(errors(newRuleSchema.safeParse({ ...valid, startsOn: "2027-01-10" })).startsOn).toEqual([START_FROM_TODAY_MESSAGE]);
    expect(newRuleSchema.safeParse({ ...valid, startsOn: "2027-01-11" }).success).toBe(true);
  });

  test("the count is a whole number from 1 to 99", () => {
    for (const count of ["0", "100", "1.5", "", "a", -1]) {
      expect(errors(newRuleSchema.safeParse({ ...valid, unit: "day", count })).count).toEqual([COUNT_MESSAGE]);
    }
    expect(newRuleSchema.safeParse({ ...valid, unit: "week", count: "99" }).success).toBe(true);
  });

  test("a yearly rule repeats every year", () => {
    expect(errors(newRuleSchema.safeParse({ ...valid, unit: "year", count: "2" })).count).toEqual([YEARLY_COUNT_MESSAGE]);
    expect(newRuleSchema.safeParse({ ...valid, unit: "year", count: 1 }).success).toBe(true);
  });

  test("an end date is needed, on or after the start, before 2100", () => {
    expect(errors(newRuleSchema.safeParse({ ...valid, endsKind: "on", endsOn: "" })).endsOn).toEqual([END_DATE_MESSAGE]);
    expect(errors(newRuleSchema.safeParse({ ...valid, endsKind: "on", endsOn: "2027-01-09" })).endsOn).toEqual([
      END_BEFORE_START_MESSAGE,
    ]);
    expect(newRuleSchema.safeParse({ ...valid, endsKind: "on", endsOn: "2027-01-10" }).success).toBe(true);
    expect(errors(newRuleSchema.safeParse({ ...valid, endsKind: "on", endsOn: "2100-01-01" })).endsOn).toEqual([
      END_TOO_LATE_MESSAGE,
    ]);
  });

  test("a limit is a whole number from 1 to 999", () => {
    for (const endsAfter of ["0", "1000", "", "2.5"]) {
      expect(errors(newRuleSchema.safeParse({ ...valid, endsKind: "after", endsAfter })).endsAfter).toEqual([LIMIT_MESSAGE]);
    }
    expect(newRuleSchema.safeParse({ ...valid, endsKind: "after", endsAfter: "999" }).success).toBe(true);
  });

  test("one submit shows every problem", () => {
    const fields = errors(
      newRuleSchema.safeParse({
        ...valid,
        amount: "abc",
        description: "",
        startsOn: "2026-01-01",
        unit: "day",
        count: "0",
        endsKind: "after",
        endsAfter: "",
      }),
    );
    expect(Object.keys(fields).sort()).toEqual(["amount", "count", "description", "endsAfter", "startsOn"]);
  });

  test("unknown keys are dropped", () => {
    expect(newRuleSchema.parse({ ...valid, userId: "x", postedCount: 5 })).not.toHaveProperty("userId");
  });
});

describe("edits", () => {
  test("an edit keeps an older rule's start, but a changed start is from today", () => {
    const edit = makeRuleSchema({ saved: "2026-06-15" });
    expect(edit.safeParse({ ...valid, startsOn: "2026-06-15" }).success).toBe(true);
    expect(errors(edit.safeParse({ ...valid, startsOn: "2026-06-16" })).startsOn).toEqual([START_FROM_TODAY_MESSAGE]);
  });

  test("the update action accepts any real start (the data layer compares it with the saved one)", () => {
    expect(ruleUpdateSchema.safeParse({ ...valid, startsOn: "2020-01-01" }).success).toBe(true);
  });
});

describe("wholeNumber", () => {
  test("text and numbers", () => {
    expect(wholeNumber(" 12 ")).toBe(12);
    expect(wholeNumber(12)).toBe(12);
    expect(wholeNumber("1.5")).toBeNull();
    expect(wholeNumber(1.5)).toBeNull();
    expect(wholeNumber("")).toBeNull();
    expect(wholeNumber(null)).toBeNull();
  });
});

// Unit 4.1b: the Add form's schema, a transaction's fields plus the optional Repeat (Question G).
describe("newTransactionSchema", () => {
  const entry = {
    type: "expense",
    amount: "45",
    currency: "SGD",
    occurredOn: "2027-01-25",
    description: "Gym",
    accountId: ACCOUNT,
    categoryId: "",
    tags: ["Health"],
  };
  const repeat = { unit: "month", count: "1", endsKind: "never", endsOn: "", endsAfter: "" };

  test("without Repeat it parses as a plain transaction", () => {
    for (const input of [entry, { ...entry, repeat: null }]) {
      expect(newTransactionSchema.parse(input)).toEqual({ ...transactionSchema.parse(entry), repeat: null });
    }
  });

  test("a plain entry may be in the past", () => {
    expect(newTransactionSchema.safeParse({ ...entry, occurredOn: "2026-06-01" }).success).toBe(true);
  });

  test("with Repeat: the schedule normalized, the end kept only for its kind", () => {
    expect(newTransactionSchema.parse({ ...entry, repeat: { ...repeat, endsKind: "after", endsAfter: "12", endsOn: "2027-12-31" } }).repeat).toEqual({
      unit: "month",
      count: 1,
      endsKind: "after",
      endsOn: null,
      endsAfter: 12,
    });
  });

  test("accepts its own output (the form sends parsed values)", () => {
    for (const input of [entry, { ...entry, repeat }, { ...entry, repeat: { ...repeat, endsKind: "on", endsOn: "2027-12-31" } }]) {
      const once = newTransactionSchema.parse(input);
      expect(newTransactionSchema.parse(once)).toEqual(once);
    }
  });

  test("with Repeat the Date is today or later in Singapore", () => {
    expect(errors(newTransactionSchema.safeParse({ ...entry, occurredOn: "2027-01-09", repeat })).occurredOn).toEqual([
      REPEAT_FROM_TODAY_MESSAGE,
    ]);
    expect(newTransactionSchema.safeParse({ ...entry, occurredOn: "2027-01-10", repeat }).success).toBe(true);
  });

  test("after N times counts this entry, so it needs at least 2", () => {
    const issues = (endsAfter: string) =>
      newTransactionSchema.safeParse({ ...entry, repeat: { ...repeat, endsKind: "after", endsAfter } }).error?.issues ?? [];
    expect(issues("1").map((issue) => [issue.path.join("."), issue.message])).toEqual([["repeat.endsAfter", REPEAT_LIMIT_MESSAGE]]);
    expect(issues("0").map((issue) => issue.message)).toEqual([LIMIT_MESSAGE]);
    expect(issues("2")).toEqual([]);
  });

  test("the schedule's errors sit under repeat, the end date after the entry's Date", () => {
    const result = newTransactionSchema.safeParse({
      ...entry,
      repeat: { unit: "year", count: "2", endsKind: "on", endsOn: "2027-01-24", endsAfter: "" },
    });
    expect(result.error?.issues.map((issue) => [issue.path.join("."), issue.message])).toEqual([
      ["repeat.count", YEARLY_COUNT_MESSAGE],
      ["repeat.endsOn", END_BEFORE_START_MESSAGE],
    ]);
  });

  test("a malformed repeat is refused", () => {
    expect(newTransactionSchema.safeParse({ ...entry, repeat: "monthly" }).success).toBe(false);
    expect(newTransactionSchema.safeParse({ ...entry, repeat: { ...repeat, count: "0" } }).success).toBe(false);
  });
});
