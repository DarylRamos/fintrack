import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
vi.mock("@/lib/db/notifications", () => ({
  markRead: vi.fn(),
  markUnread: vi.fn(),
  markAllRead: vi.fn(),
  deleteNotification: vi.fn(),
}));

import { refresh } from "next/cache";

import * as actions from "@/app/(app)/notifications/actions";
import { getSignedInUser } from "@/lib/auth/session";
import * as data from "@/lib/db/notifications";

// The notification actions (unit 6.2): session first, then the input, then the data layer with the session's user.

const id = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";
const upTo = "2026-12-26T06:05:00.000Z";
const single = [
  ["markNotificationRead", "markRead"],
  ["markNotificationUnread", "markUnread"],
  ["deleteNotification", "deleteNotification"],
] as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSignedInUser).mockResolvedValue({ userId: "u1", email: "a@example.com", aal: "aal1" });
  vi.mocked(data.markAllRead).mockResolvedValue();
  for (const [, change] of single) {
    vi.mocked(data[change]).mockResolvedValue(true);
  }
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe.each(single)("%s", (action, change) => {
  test("changes the session user's own and refreshes", async () => {
    expect(await actions[action](id)).toEqual({ data: null });
    expect(data[change]).toHaveBeenCalledWith("u1", id);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("refuses no session, a bad ID, a missing one and a failure, without refreshing", async () => {
    vi.mocked(getSignedInUser).mockResolvedValueOnce(null);
    expect(await actions[action](id)).toMatchObject({ error: { code: "NOT_SIGNED_IN" } });
    expect(await actions[action]("nope")).toMatchObject({ error: { code: "NOT_FOUND" } });
    expect(data[change]).not.toHaveBeenCalled();
    vi.mocked(data[change]).mockResolvedValueOnce(false);
    expect(await actions[action](id)).toMatchObject({ error: { code: "NOT_FOUND" } });
    vi.mocked(data[change]).mockRejectedValueOnce(new Error("secret"));
    expect(await actions[action](id)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(refresh).not.toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/secret|7d444840/);
  });
});

test("markAllNotificationsRead", async () => {
  expect(await actions.markAllNotificationsRead(upTo)).toEqual({ data: null });
  expect(data.markAllRead).toHaveBeenCalledWith("u1", upTo);
  expect(await actions.markAllNotificationsRead("later")).toMatchObject({ error: { code: "INVALID_INPUT" } });
  vi.mocked(getSignedInUser).mockResolvedValueOnce(null);
  expect(await actions.markAllNotificationsRead(upTo)).toMatchObject({ error: { code: "NOT_SIGNED_IN" } });
  expect(data.markAllRead).toHaveBeenCalledTimes(1);
  expect(refresh).toHaveBeenCalledTimes(1);
});
