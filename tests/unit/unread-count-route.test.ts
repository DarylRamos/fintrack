import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
vi.mock("@/lib/db/notifications", () => ({ countUnread: vi.fn(), latestNotifications: vi.fn() }));

import { GET as getLatest } from "@/app/api/notifications/latest/route";
import { GET } from "@/app/api/notifications/unread-count/route";
import { fetchLatest, LATEST_PATH } from "@/components/notifications/fetch-latest";
import { CHECK_AFTER_MS, createUnreadCheck, UNREAD_COUNT_PATH } from "@/components/notifications/unread-check";
import { getSignedInUser } from "@/lib/auth/session";
import { countUnread, latestNotifications } from "@/lib/db/notifications";

// The bell's check on returning to the tab (unit 6.2, Question E): the endpoint and the browser's side of it. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Freshness.

describe("GET /api/notifications/unread-count", () => {
  beforeEach(() => {
    vi.mocked(getSignedInUser).mockReset().mockResolvedValue({ userId: "u1", email: "a@example.com", aal: "aal1" });
    vi.mocked(countUnread).mockReset().mockResolvedValue(3);
  });

  test("answers the signed-in user's count, never stored", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ data: { count: 3 } });
    expect(countUnread).toHaveBeenCalledWith("u1");
  });

  test("401 without a finished session, and reads nothing", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(countUnread).not.toHaveBeenCalled();
  });

  test("a failed read is 500, logged without details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(countUnread).mockRejectedValue(new Error("secret host"));
    expect((await GET()).status).toBe(500);
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
    log.mockRestore();
  });
});

describe("createUnreadCheck", () => {
  function setUp(answer: () => Promise<Response> = async () => Response.json({ data: { count: 5 } })) {
    let time = 0;
    const fetchCount = vi.fn((path: string) => {
      void path;
      return answer();
    });
    const check = createUnreadCheck({ fetchCount, now: () => time });
    return { check, fetchCount, pass: (ms: number) => (time += ms) };
  }

  test("asks only once the count is a minute old, and at most once a minute", async () => {
    const { check, fetchCount, pass } = setUp();
    pass(CHECK_AFTER_MS - 1);
    expect(await check.check()).toBeNull();
    expect(fetchCount).not.toHaveBeenCalled();
    pass(1);
    expect(await check.check()).toBe(5);
    expect(fetchCount).toHaveBeenCalledWith(UNREAD_COUNT_PATH);
    expect(await check.check()).toBeNull();
    expect(fetchCount).toHaveBeenCalledTimes(1);
  });

  test("a server count restarts the minute", async () => {
    const { check, fetchCount, pass } = setUp();
    pass(CHECK_AFTER_MS);
    check.received();
    expect(await check.check()).toBeNull();
    expect(fetchCount).not.toHaveBeenCalled();
  });

  test("an answer older than a server count is dropped", async () => {
    let release = () => {};
    const { check, pass } = setUp(
      () => new Promise((resolve) => (release = () => resolve(Response.json({ data: { count: 9 } })))),
    );
    pass(CHECK_AFTER_MS);
    const asked = check.check();
    check.received();
    release();
    expect(await asked).toBeNull();
  });

  test("a failure or an odd answer changes nothing", async () => {
    const answers: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError("offline")),
      async () => new Response("{}", { status: 401 }),
      async () => new Response("<html>"),
      async () => Response.json({ data: { count: -1 } }),
    ];
    for (const answer of answers) {
      const { check, pass } = setUp(answer);
      pass(CHECK_AFTER_MS);
      expect(await check.check()).toBeNull();
    }
  });
});

describe("GET /api/notifications/latest and the panel's read of it", () => {
  const record = {
    id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10",
    kind: "significant_transaction" as const,
    subject: "Laptop",
    amount: "2400.00",
    currency: "SGD",
    read: false,
    createdAt: "2026-12-26T06:05:00.000Z",
    transactionId: "t1",
    type: "expense" as const,
  };

  beforeEach(() => {
    vi.mocked(getSignedInUser).mockReset().mockResolvedValue({ userId: "u1", email: "a@example.com", aal: "aal1" });
    vi.mocked(latestNotifications).mockReset().mockResolvedValue({ items: [record], unread: 4, newestAt: "2026-12-27T01:00:00.000Z" });
  });

  test("finished text for the signed-in user, never stored, and the browser accepts it", async () => {
    const response = await getLatest();
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(latestNotifications).toHaveBeenCalledWith("u1");
    const request = vi.fn(async (path: string) => {
      expect(path).toBe(LATEST_PATH);
      return response;
    });
    expect(await fetchLatest(request)).toMatchObject({
      items: [{ title: "Large expense: Laptop", href: "/transactions/t1", read: false }],
      unread: 4,
      // Not the first item's: a newer one that is read comes after the unread ones.
      newestAt: "2026-12-27T01:00:00.000Z",
    });
  });

  test("401 without a finished session, reading nothing; the panel gets null", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    const response = await getLatest();
    expect(response.status).toBe(401);
    expect(latestNotifications).not.toHaveBeenCalled();
    expect(await fetchLatest(async () => response)).toBeNull();
    expect(await fetchLatest(() => Promise.reject(new TypeError("offline")))).toBeNull();
    expect(await fetchLatest(async () => Response.json({ data: { items: [{ href: "https://x" }] } }))).toBeNull();
  });
});
