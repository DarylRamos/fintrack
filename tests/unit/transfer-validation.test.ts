import { describe, expect, test } from "vitest";
import { z } from "zod";

import { transferIdSchema, transferSchema } from "@/lib/validation/transfer";

// The transfer schema (unit 2.5), shared by the Transfer tab and the actions. See
// context/feature-specs/phase-2/2.5-transfers.md, Validation.

const FROM = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const TO = "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d";

const base = {
  fromAccountId: FROM,
  toAccountId: TO,
  fromCurrency: "SGD",
  toCurrency: "SGD",
  amount: "100",
  toAmount: "",
  fee: "",
  occurredOn: "2026-11-27",
  note: "",
};

function errors(input: unknown) {
  const result = transferSchema.safeParse(input);
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
}

describe("transferSchema", () => {
  test("in one currency, toAmount is ignored and set to the amount; empty fee and note are null", () => {
    expect(transferSchema.parse({ ...base, toAmount: "999" })).toEqual({
      ...base,
      amount: "100.00",
      toAmount: "100.00",
      fee: null,
      note: null,
    });
  });

  test("across currencies, Amount received is required and checked in To's decimal places", () => {
    const cross = { ...base, toCurrency: "JPY" };
    expect(errors(cross)).toEqual({ toAmount: ["Enter the amount received."] });
    expect(errors({ ...cross, toAmount: "11250.5" })).toEqual({ toAmount: ["JPY amounts have no decimal places."] });
    expect(errors({ ...cross, toAmount: "-5" })).toEqual({ toAmount: ["Enter the amount without a sign."] });
    expect(transferSchema.parse({ ...cross, toAmount: "11,250" })).toMatchObject({ amount: "100.00", toAmount: "11250" });
  });

  test("each account is required, and they must differ", () => {
    expect(errors({ ...base, fromAccountId: "", toAccountId: "" })).toEqual({
      fromAccountId: ["Choose the account the money left."],
      toAccountId: ["Choose the account the money went to."],
    });
    expect(errors({ ...base, toAccountId: FROM })).toEqual({ toAccountId: ["Choose two different accounts."] });
  });

  test("the amount is checked in From's currency", () => {
    expect(errors({ ...base, amount: "" })).toEqual({ amount: ["Enter an amount."] });
    expect(errors({ ...base, amount: "0" })).toEqual({ amount: ["Enter an amount above 0."] });
    expect(errors({ ...base, fromCurrency: "JPY", toCurrency: "JPY", amount: "1.5" })).toEqual({
      amount: ["JPY amounts have no decimal places."],
    });
  });

  test("the fee is optional, in From's decimal places", () => {
    expect(transferSchema.parse({ ...base, fee: " 1.5 " }).fee).toBe("1.50");
    expect(transferSchema.parse({ ...base, fee: null }).fee).toBeNull();
    expect(transferSchema.parse({ ...base, fee: undefined }).fee).toBeNull();
    expect(errors({ ...base, fee: "abc" })).toEqual({ fee: ["Enter a fee, such as 1.50, or leave it empty."] });
    expect(errors({ ...base, fee: "0" })).toEqual({ fee: ["Enter a fee, such as 1.50, or leave it empty."] });
    expect(errors({ ...base, fee: "1.234" })).toEqual({ fee: ["SGD amounts have at most 2 decimal places."] });
    expect(errors({ ...base, fromCurrency: "JPY", toCurrency: "JPY", fee: "x" })).toEqual({
      fee: ["Enter a fee, such as 150, or leave it empty."],
    });
  });

  test("the note is trimmed, up to 100 characters, with no line breaks", () => {
    expect(transferSchema.parse({ ...base, note: "  Card payment " }).note).toBe("Card payment");
    expect(transferSchema.parse({ ...base, note: "   " }).note).toBeNull();
    expect(transferSchema.parse({ ...base, note: "é".repeat(100) }).note).toHaveLength(100);
    expect(errors({ ...base, note: "a".repeat(101) })).toEqual({ note: ["Use at most 100 characters."] });
    expect(errors({ ...base, note: "two\nlines" })).toEqual({ note: ["Remove line breaks and tabs."] });
  });

  test("the date follows a transaction's rules", () => {
    expect(errors({ ...base, occurredOn: "2026-02-30" })).toEqual({ occurredOn: ["Enter a date."] });
    expect(errors({ ...base, occurredOn: "1999-12-31" })).toEqual({ occurredOn: ["Enter a date from 1 Jan 2000."] });
  });

  test("every field error shows in one submit", () => {
    expect(
      Object.keys(
        errors({ ...base, toAccountId: FROM, amount: "x", fee: "x", note: "a".repeat(101), occurredOn: "" }),
      ).sort(),
    ).toEqual(["amount", "fee", "note", "occurredOn", "toAccountId"]);
  });

  test("a bad currency adds no amount error", () => {
    expect(errors({ ...base, fromCurrency: "XXX", amount: "x" })).toEqual({
      fromCurrency: ["Choose a currency from the list."],
    });
  });

  test("unknown keys are dropped, and parsing the output again gives the same result", () => {
    const once = transferSchema.parse({
      ...base,
      toCurrency: "JPY",
      toAmount: "11250",
      fee: "2",
      note: "Top-up",
      userId: "x",
      id: "y",
    });
    expect(once).not.toHaveProperty("userId");
    expect(once).not.toHaveProperty("id");
    expect(transferSchema.parse(once)).toEqual(once);
    const same = transferSchema.parse(base);
    expect(transferSchema.parse(same)).toEqual(same);
  });
});

describe("transferIdSchema", () => {
  test("accepts a UUID only", () => {
    expect(transferIdSchema.safeParse(FROM).success).toBe(true);
    expect(transferIdSchema.safeParse("1; drop table transfers").success).toBe(false);
  });
});
