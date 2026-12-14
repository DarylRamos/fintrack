import { describe, expect, test } from "vitest";

import { ACCOUNT_KIND_ICONS, ACCOUNT_KIND_LABELS, ACCOUNT_KINDS, DEFAULT_ACCOUNT_KIND } from "@/lib/accounts/kinds";

// The kinds of account (unit 2.4, Question B2). See context/feature-specs/phase-2/2.4-accounts.md, Data Model.

describe("account kinds", () => {
  test("are the enum's values, in the Kind select's order", () => {
    expect(ACCOUNT_KINDS).toEqual(["cash", "bank", "credit_card", "e_wallet", "other"]);
  });

  test("each has a label and an icon", () => {
    for (const kind of ACCOUNT_KINDS) {
      expect(ACCOUNT_KIND_LABELS[kind]).toMatch(/\S/);
      expect(ACCOUNT_KIND_ICONS[kind]).toBeTruthy();
    }
    expect(Object.keys(ACCOUNT_KIND_LABELS).sort()).toEqual([...ACCOUNT_KINDS].sort());
    expect(Object.keys(ACCOUNT_KIND_ICONS).sort()).toEqual([...ACCOUNT_KINDS].sort());
  });

  test("the labels are unique and match the spec", () => {
    const labels = ACCOUNT_KINDS.map((kind) => ACCOUNT_KIND_LABELS[kind]);
    expect(labels).toEqual(["Cash", "Bank account", "Credit card", "E-wallet", "Other"]);
    expect(new Set(labels).size).toBe(labels.length);
  });

  test("a new account starts as a bank account", () => {
    expect(DEFAULT_ACCOUNT_KIND).toBe("bank");
  });
});
