import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// The session helper, the data layer and Next's refresh are mocked, so no database is touched. See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Preferences.
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
vi.mock("@/lib/db/profiles", () => ({ saveNotificationPreferences: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

import { refresh } from "next/cache";

import { updateNotificationPreferences } from "@/app/(app)/settings/notification-actions";
import { getSignedInUser } from "@/lib/auth/session";
import { saveNotificationPreferences } from "@/lib/db/profiles";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };

function logged(): string {
  return JSON.stringify(vi.mocked(console.error).mock.calls);
}

describe("updateNotificationPreferences (unit 6.3)", () => {
  const input = { budgetAlerts: true, significantAlerts: true, amount: "1,000", currency: "SGD" };
  const stored = { currency: "SGD" as const, budgetAlerts: true, significantAlerts: true, significantAmount: "1000.00" };

  beforeEach(() => {
    vi.mocked(getSignedInUser).mockReset().mockResolvedValue(user);
    vi.mocked(saveNotificationPreferences).mockReset().mockResolvedValue(stored);
    vi.mocked(refresh).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("needs a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await updateNotificationPreferences(input)).toMatchObject({ error: { code: "NOT_SIGNED_IN" } });
    expect(saveNotificationPreferences).not.toHaveBeenCalled();
  });

  test("saves the canonical amount for the session's user, refreshes, and returns what was stored", async () => {
    expect(await updateNotificationPreferences({ ...input, userId: "someone-else" })).toEqual({ data: stored });
    expect(saveNotificationPreferences).toHaveBeenCalledWith(user.userId, { ...input, amount: "1000.00" });
    expect(refresh).toHaveBeenCalledOnce();
  });

  test("the large alerts need an amount; off, whatever the hidden field holds is ignored", async () => {
    expect(await updateNotificationPreferences({ ...input, amount: "" })).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { amount: ["Enter an amount."] } },
    });
    expect(await updateNotificationPreferences({ ...input, amount: "0" })).toMatchObject({
      error: { fieldErrors: { amount: ["Enter an amount above 0."] } },
    });
    expect(saveNotificationPreferences).not.toHaveBeenCalled();
    await updateNotificationPreferences({ ...input, significantAlerts: false, amount: "nonsense" });
    expect(vi.mocked(saveNotificationPreferences).mock.calls[0][1]).toMatchObject({ significantAlerts: false, amount: "" });
  });

  test("a currency changed in another tab, and a failed save", async () => {
    vi.mocked(saveNotificationPreferences).mockResolvedValue({ error: "currency" });
    expect(await updateNotificationPreferences(input)).toEqual({
      error: { code: "STALE", message: "Your preferred currency changed. Reload and try again." },
    });
    vi.mocked(saveNotificationPreferences).mockRejectedValue(new Error("secret-host 1000.00"));
    expect(await updateNotificationPreferences(input)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(logged()).not.toMatch(/secret-host|1000/);
    expect(refresh).not.toHaveBeenCalled();
  });
});
