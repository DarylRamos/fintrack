import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { formatDateTime } from "@/lib/dates";
import type { NotificationRecord } from "@/lib/db/notifications";
import { notificationView } from "@/lib/notifications/view";

// A notification's words and address (unit 6.2). See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Wording.

const NBSP = "\u00a0";
const shared = { id: "n1", currency: "SGD", read: false, createdAt: "2026-12-26T06:05:00.000Z" };

function budget(kind: "budget_nearing" | "budget_over", amount: string, overrides = {}): NotificationRecord {
  return { ...shared, kind, subject: "Groceries", amount, limit: "400.00", month: "2026-12", budgetId: "b1", ...overrides };
}

function transaction(type: "income" | "expense", overrides = {}): NotificationRecord {
  return { ...shared, kind: "significant_transaction", subject: "Laptop", amount: "2400.00", type, transactionId: "t1", ...overrides };
}

describe("notificationView", () => {
  test("a budget nearing its limit", () => {
    expect(notificationView(budget("budget_nearing", "328.00"))).toEqual({
      id: "n1",
      icon: "nearing",
      title: "Groceries is nearing its limit",
      detail: `SGD${NBSP}328.00 of SGD${NBSP}400.00 spent in December 2026${NBSP}·${NBSP}82%`,
      href: "/budgets/b1",
      time: "26 Dec 2026, 14:05",
      read: false,
    });
  });

  test("a budget over its limit", () => {
    const view = notificationView(budget("budget_over", "425.00"));
    expect(view).toMatchObject({ icon: "over", title: "Groceries is over budget" });
    expect(view.detail).toBe(`SGD${NBSP}425.00 of SGD${NBSP}400.00 spent in December 2026${NBSP}·${NBSP}106%`);
  });

  test("100% only at exactly the limit", () => {
    expect(notificationView(budget("budget_nearing", "398.40")).detail).toMatch(/\s99%$/);
    expect(notificationView(budget("budget_nearing", "400.00")).detail).toMatch(/\s100%$/);
    expect(notificationView(budget("budget_over", "400.80")).detail).toMatch(/\s101%$/);
  });

  test("a significant expense carries a minus sign, an income doesn't", () => {
    expect(notificationView(transaction("expense"))).toMatchObject({
      icon: "expense",
      title: "Large expense: Laptop",
      detail: `-SGD${NBSP}2,400.00`,
      href: "/transactions/t1",
    });
    expect(notificationView(transaction("income", { subject: "Salary" }))).toMatchObject({
      icon: "income",
      title: "Large income: Salary",
      detail: `SGD${NBSP}2,400.00`,
    });
  });

  test("a currency with no decimals, and one no longer offered", () => {
    expect(notificationView(transaction("expense", { currency: "JPY", amount: "150000" })).detail).toBe("-¥150,000");
    expect(notificationView(transaction("income", { currency: "XXX", amount: "5.00" })).detail).toBe("XXX 5.00");
  });
});

describe("formatDateTime", () => {
  test("is in Asia/Singapore, across midnight UTC", () => {
    expect(formatDateTime("2026-12-25T15:59:00.000Z")).toBe("25 Dec 2026, 23:59");
    expect(formatDateTime("2026-12-25T16:00:00.000Z")).toBe("26 Dec 2026, 00:00");
  });
});
