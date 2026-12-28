import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// Mocked, so the real Prisma Client and `server-only` are never loaded.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/recurring-rules", () => ({ listDueRules: vi.fn(), postRuleEntry: vi.fn() }));
vi.mock("@/lib/notifications/raise", () => ({ raiseAlerts: vi.fn() }));
vi.mock("@/lib/recurring/posting", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/recurring/posting")>()),
  postDueEntries: vi.fn(),
}));

import * as route from "@/app/api/cron/recurring/route";
import { listDueRules, postRuleEntry } from "@/lib/db/recurring-rules";
import { raiseAlerts } from "@/lib/notifications/raise";
import { postDueEntries, type PostingResult, RecurringPostingError } from "@/lib/recurring/posting";

// POST /api/cron/recurring (unit 4.2), with the run mocked. See
// context/feature-specs/phase-4/4.2-daily-recurring-posting.md.

const { POST } = route;
const secret = "test-secret-0123456789";
const url = "http://localhost/api/cron/recurring";

const result: PostingResult = {
  today: "2027-01-10",
  rules: 3,
  added: 4,
  alreadyAdded: 1,
  paused: 0,
  failed: 0,
  alerts: 2,
  alertsFailed: 0,
  more: false,
};

function request(authorization?: string): Request {
  const headers: Record<string, string> = { "ce-id": "run-123" };
  if (authorization) {
    headers.authorization = authorization;
  }
  return new Request(url, { method: "POST", headers });
}

// Anything a log line or a body must never hold: IDs, amounts, descriptions, hosts, messages.
const PRIVATE = /1b4e28ba|Secret|1800|example|detail/;

describe("POST /api/cron/recurring", () => {
  beforeEach(() => {
    vi.mocked(postDueEntries).mockReset();
    vi.stubEnv("CRON_SECRET", secret);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  test("exports only POST, with a 60-second limit", () => {
    expect(Object.keys(route).sort()).toEqual(["POST", "maxDuration"]);
    expect(route.maxDuration).toBe(60);
  });

  test("returns 500 when CRON_SECRET is unset, and does no work", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: { code: "CRON_NOT_CONFIGURED", message: "Scheduled jobs are not configured." },
    });
    expect(postDueEntries).not.toHaveBeenCalled();
  });

  test.each([
    ["without a header", undefined],
    ["with a wrong secret", "Bearer wrong-secret"],
  ])("returns 401 %s and does no work", async (_case, header) => {
    const response = await POST(request(header));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { code: "UNAUTHORIZED", message: "Unauthorized." } });
    expect(postDueEntries).not.toHaveBeenCalled();
  });

  test("returns 200 with the counts, wires the data layer, and logs one line", async () => {
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.mocked(postDueEntries).mockResolvedValue({ result, errorNames: [], alertErrorNames: [] });
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: result });
    const options = vi.mocked(postDueEntries).mock.calls[0][0];
    expect(options.store.listDue).toBe(listDueRules);
    expect(options.store.post).toBe(postRuleEntry);
    expect(options.alert).toBe(raiseAlerts);
    expect(consoleLog).toHaveBeenCalledOnce();
    expect(String(consoleLog.mock.calls[0][0])).toBe(
      "recurring: ok (today 2027-01-10, rules 3, added 4, already added 1, paused 0, failed 0, alerts 2, alerts failed 0, more no, run run-123)",
    );
  });

  test("a failed rule makes it a 500 with the counts, logged by error name only", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(postDueEntries).mockResolvedValue({
      result: { ...result, failed: 2, more: true },
      errorNames: ["TypeError", "PrismaClientKnownRequestError"],
      alertErrorNames: [],
    });
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error.code).toBe("RECURRING_POSTING_FAILED");
    expect(body.data).toMatchObject({ added: 4, failed: 2 });
    expect(String(consoleError.mock.calls[0][0])).toBe(
      "recurring: failed (today 2027-01-10, rules 3, added 4, already added 1, paused 0, failed 2, alerts 2, alerts failed 0, more yes, " +
        "errors TypeError PrismaClientKnownRequestError, run run-123)",
    );
  });

  test("failed alerts are logged by error name, and the run is still a 200 (unit 6.3)", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(postDueEntries).mockResolvedValue({
      result: { ...result, alertsFailed: 1 },
      errorNames: [],
      alertErrorNames: ["TypeError"],
    });
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ added: 4, alertsFailed: 1 });
    expect(consoleError.mock.calls).toEqual([["recurring: alerts failed (errors TypeError, run run-123)"]]);
  });

  test("a listing failure is a 503 without details", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const cause = Object.assign(new Error("connect failed: db.example.internal detail"), {
      name: "PrismaClientInitializationError",
    });
    vi.mocked(postDueEntries).mockRejectedValue(new RecurringPostingError({ ...result, added: 1 }, cause));
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(503);
    const body = await response.text();
    expect(JSON.parse(body).error.code).toBe("DATABASE_UNAVAILABLE");
    expect(body).not.toMatch(PRIVATE);
    const line = String(consoleError.mock.calls[0][0]);
    expect(line).toContain("recurring: database failed (PrismaClientInitializationError, today 2027-01-10");
    expect(line).not.toMatch(PRIVATE);
  });

  test("any other error is a 500 logged by name only", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(postDueEntries).mockRejectedValue(new RangeError("Secret rent 1800.00 for 1b4e28ba detail"));
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(500);
    expect(await response.text()).not.toMatch(PRIVATE);
    expect(String(consoleError.mock.calls[0][0])).toBe("recurring: failed (RangeError, run run-123)");
  });

  test.each([
    ["success", `Bearer ${secret}`],
    ["refusal", undefined],
  ])("sets Cache-Control: no-store on %s", async (_case, header) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.mocked(postDueEntries).mockResolvedValue({ result, errorNames: [], alertErrorNames: [] });
    const response = await POST(request(header));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
