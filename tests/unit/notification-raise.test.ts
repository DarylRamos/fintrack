import { afterEach, beforeEach, expect, test, vi } from "vitest";

// alertAfterSave (unit 6.3): a failure is logged by name only and never reaches the save. The data layer is mocked;
// raising itself is tested on a real Postgres (tests/db/notification-alerts.test.ts).
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/profiles", () => ({ getNotificationPreferences: vi.fn() }));
vi.mock("@/lib/db/budgets", () => ({ listBudgets: vi.fn() }));
vi.mock("@/lib/db/notifications", () => ({ createNotification: vi.fn(), raisedBudgetKinds: vi.fn() }));
vi.mock("@/lib/db/history", () => ({ sumByCategory: vi.fn() }));
vi.mock("@/lib/fx/index", () => ({ getRateLookup: vi.fn() }));

import { listBudgets } from "@/lib/db/budgets";
import { createNotification } from "@/lib/db/notifications";
import { getNotificationPreferences } from "@/lib/db/profiles";
import { alertAfterSave, raiseAlerts } from "@/lib/notifications/raise";
import type { SavedEntry } from "@/lib/notifications/rules";

const entry: SavedEntry = {
  id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10",
  type: "expense",
  amount: "2400.00",
  currency: "SGD",
  occurredOn: "2026-12-27",
  description: "Secret laptop",
  categoryId: "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c",
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("a failure is logged by name only, and nothing is thrown", async () => {
  vi.mocked(getNotificationPreferences).mockRejectedValue(new TypeError("Secret laptop 2400.00 user-1"));
  await expect(alertAfterSave("user-1", entry)).resolves.toBeUndefined();
  const line = JSON.stringify(vi.mocked(console.error).mock.calls);
  expect(line).toContain("TypeError");
  expect(line).not.toMatch(/Secret|2400|user-1/);
});

test("both alerts off: only the preferences are read", async () => {
  vi.mocked(getNotificationPreferences).mockResolvedValue({
    currency: "SGD",
    budgetAlerts: false,
    significantAlerts: false,
    significantAmount: "1.00",
  });
  expect(await raiseAlerts("user-1", [entry], new Date("2026-12-27T05:00:00.000Z"))).toBe(0);
  expect(listBudgets).not.toHaveBeenCalled();
  expect(createNotification).not.toHaveBeenCalled();
});
