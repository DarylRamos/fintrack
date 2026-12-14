import { describe, expect, test } from "vitest";

import {
  deleteTransferText,
  isIncomplete,
  pageAccountName,
  plainAmount,
  sideAccountName,
  transferRowLabel,
  transferRowText,
} from "@/components/transfers/transfer-text";

import { BANK, CASH, transferView } from "./transfer-fixtures";

// A transfer's wording (unit 2.5). See context/feature-specs/phase-2/2.5-transfers.md, Pages and UI.

const NBSP = " ";

describe("transferRowText", () => {
  test("the sent row is on From, with a minus; the received row on To, with a plus", () => {
    const transfer = transferView();
    expect(transferRowText(transfer, "sent")).toEqual({
      title: "Sent to BDO debit",
      account: "Cash",
      amount: `-SGD${NBSP}100.00`,
    });
    expect(transferRowText(transfer, "received")).toEqual({
      title: "Received from Cash",
      account: "BDO debit",
      amount: `+SGD${NBSP}100.00`,
    });
  });

  test("each row is in its own account's currency", () => {
    const transfer = transferView({ received: { account: BANK, amount: "4180.00", currency: "PHP" } });
    expect(transferRowText(transfer, "sent").amount).toBe(`-SGD${NBSP}100.00`);
    expect(transferRowText(transfer, "received").amount).toBe("+₱4,180.00");
  });

  test("a deleted account is marked, and a missing side reads 'a deleted account'", () => {
    const deleted = transferView({ received: { account: { ...BANK, deleted: true }, amount: "100.00", currency: "SGD" } });
    expect(transferRowText(deleted, "sent").title).toBe("Sent to BDO debit (deleted)");
    expect(transferRowText(deleted, "received").account).toBe("BDO debit (deleted)");
    const missing = transferView({ sent: { account: null, amount: "100.00", currency: "SGD" } });
    expect(transferRowText(missing, "received").title).toBe("Received from a deleted account");
  });

  test("the accessible name says what the row is", () => {
    const text = transferRowText(transferView(), "sent");
    expect(transferRowLabel(text, "27 Nov 2026", null)).toBe(
      `Sent to BDO debit, transfer, Cash, -SGD${NBSP}100.00, 27 Nov 2026`,
    );
    expect(transferRowLabel(text, "27 Nov 2026", "Top-up")).toBe(
      `Sent to BDO debit, transfer, Cash, -SGD${NBSP}100.00, 27 Nov 2026, Top-up`,
    );
  });
});

describe("other wording", () => {
  test("names on the transfer's page", () => {
    expect(pageAccountName({ account: CASH, amount: "1.00", currency: "SGD" })).toBe("Cash");
    expect(pageAccountName({ account: null, amount: "1.00", currency: "SGD" })).toBe("Deleted account");
    expect(sideAccountName({ account: null, amount: "1.00", currency: "SGD" })).toBe("a deleted account");
  });

  test("amounts with no sign; a code no longer in the list prints as the code", () => {
    expect(plainAmount({ amount: "11250", currency: "JPY" })).toBe("¥11,250");
    expect(plainAmount({ amount: "12.00", currency: "BGN" })).toBe("BGN 12.00");
  });

  test("a transfer is incomplete once a side is missing", () => {
    expect(isIncomplete(transferView())).toBe(false);
    expect(isIncomplete(transferView({ sent: { account: null, amount: "1.00", currency: "SGD" } }))).toBe(true);
  });

  test("the delete dialog says the whole transfer goes and the balances move back (owner's answer H)", () => {
    expect(deleteTransferText({ hasFee: true, incomplete: false })).toBe(
      "It's removed for good, with its fee, and both accounts' balances change. This can't be undone.",
    );
    expect(deleteTransferText({ hasFee: false, incomplete: false })).toBe(
      "It's removed for good, and both accounts' balances change. This can't be undone.",
    );
    expect(deleteTransferText({ hasFee: false, incomplete: true })).toBe(
      "It's removed for good, and the remaining account's balance changes. This can't be undone.",
    );
  });
});
