import { describe, expect, test } from "vitest";
import { z } from "zod";

import {
  accountIdSchema,
  accountSchema,
  confirmNameSchema,
  nameMatches,
} from "@/lib/validation/account";

// An account's fields (unit 2.4). See context/feature-specs/phase-2/2.4-accounts.md, Validation.

const valid = { name: "  BDO debit card  ", kind: "bank", currency: "PHP", openingBalance: "-1,200.5" };

function errorsFor(input: unknown) {
  const result = accountSchema.safeParse(input);
  expect(result.success).toBe(false);
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
}

describe("accountSchema", () => {
  test("accepts a valid account: the name trimmed and the opening balance signed and canonical", () => {
    expect(accountSchema.parse(valid)).toEqual({
      name: "BDO debit card",
      kind: "bank",
      currency: "PHP",
      openingBalance: "-1200.50",
    });
  });

  test("an empty opening balance is zero", () => {
    expect(accountSchema.parse({ ...valid, openingBalance: "" }).openingBalance).toBe("0.00");
    expect(accountSchema.parse({ ...valid, openingBalance: "  ", currency: "JPY" }).openingBalance).toBe("0");
  });

  test("accepts its own output: parsing twice gives the same result", () => {
    for (const input of [valid, { ...valid, currency: "JPY", openingBalance: "1,500" }, { ...valid, openingBalance: "" }]) {
      const once = accountSchema.parse(input);
      expect(accountSchema.parse(once)).toEqual(once);
    }
  });

  test("drops an id or userId in the input", () => {
    const parsed = accountSchema.parse({ ...valid, id: "x", userId: "someone-else" });
    expect(parsed).not.toHaveProperty("id");
    expect(parsed).not.toHaveProperty("userId");
  });

  describe("name", () => {
    test("accepts 40 characters, counted as characters", () => {
      expect(accountSchema.parse({ ...valid, name: "a".repeat(40) }).name).toHaveLength(40);
      expect(accountSchema.parse({ ...valid, name: "😀".repeat(40) }).name).toBe("😀".repeat(40));
    });

    test("refuses 41 characters", () => {
      expect(errorsFor({ ...valid, name: "a".repeat(41) }).name).toEqual(["Use at most 40 characters."]);
    });

    test.each([[""], ["   "], [undefined]])("refuses %j", (name) => {
      expect(errorsFor({ ...valid, name }).name).toEqual(["Enter a name."]);
    });

    test("refuses line breaks and tabs", () => {
      expect(errorsFor({ ...valid, name: "Cash\twallet" }).name).toEqual(["Remove line breaks and tabs."]);
    });
  });

  test.each([["savings"], [""], [undefined]])("refuses the kind %j", (kind) => {
    expect(errorsFor({ ...valid, kind }).kind).toEqual(["Choose a kind of account."]);
  });

  test("refuses a currency outside the list, and then adds no opening balance error", () => {
    const errors = errorsFor({ ...valid, currency: "XXX", openingBalance: "abc" });
    expect(errors.currency).toEqual(["Choose a currency from the list."]);
    expect(errors.openingBalance).toBeUndefined();
  });

  describe("opening balance", () => {
    test.each([["abc"], ["+5"], ["--1"], ["1-"]])("refuses %j with the example", (openingBalance) => {
      expect(errorsFor({ ...valid, openingBalance }).openingBalance).toEqual(["Enter an amount, such as 0 or -250.00."]);
    });

    test("words the example for a currency with no decimal places", () => {
      expect(errorsFor({ ...valid, currency: "JPY", openingBalance: "abc" }).openingBalance).toEqual([
        "Enter an amount, such as 0 or -250.",
      ]);
    });

    test("uses unit 2.1's decimal-places and range messages", () => {
      expect(errorsFor({ ...valid, openingBalance: "-1.234" }).openingBalance).toEqual([
        "PHP amounts have at most 2 decimal places.",
      ]);
      expect(errorsFor({ ...valid, currency: "JPY", openingBalance: "12.5" }).openingBalance).toEqual([
        "JPY amounts have no decimal places.",
      ]);
      expect(errorsFor({ ...valid, openingBalance: "-1,000,000,000,000" }).openingBalance).toEqual([
        "Enter an amount up to 999,999,999,999.",
      ]);
    });
  });

  test("shows every error at once, including the opening balance's", () => {
    expect(errorsFor({ name: "", kind: "", currency: "SGD", openingBalance: "1.234" })).toEqual({
      name: ["Enter a name."],
      kind: ["Choose a kind of account."],
      openingBalance: ["SGD amounts have at most 2 decimal places."],
    });
  });
});

describe("accountIdSchema", () => {
  test("accepts a UUID and refuses anything else", () => {
    expect(accountIdSchema.safeParse("3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c").success).toBe(true);
    for (const id of ["", "1", "cash", 42, null]) {
      expect(accountIdSchema.safeParse(id).success).toBe(false);
    }
  });
});

describe("nameMatches (Question E2)", () => {
  test("ignores case and surrounding spaces", () => {
    expect(nameMatches("gcash", "GCash")).toBe(true);
    expect(nameMatches("  GCASH  ", "GCash")).toBe(true);
    expect(nameMatches("GCash", "GCash")).toBe(true);
  });

  test("refuses anything else", () => {
    expect(nameMatches("", "GCash")).toBe(false);
    expect(nameMatches("G Cash", "GCash")).toBe(false);
    expect(nameMatches("GCas", "GCash")).toBe(false);
    expect(nameMatches("GCash1", "GCash")).toBe(false);
  });
});

describe("confirmNameSchema", () => {
  test("accepts typed text up to 40 characters, trimmed, or null", () => {
    expect(confirmNameSchema.parse("  gcash ")).toBe("gcash");
    expect(confirmNameSchema.parse(null)).toBeNull();
    expect(confirmNameSchema.parse("a".repeat(40))).toHaveLength(40);
  });

  test("refuses longer text and other types", () => {
    for (const value of ["a".repeat(41), 42, undefined, {}]) {
      expect(confirmNameSchema.safeParse(value).success).toBe(false);
    }
  });
});
