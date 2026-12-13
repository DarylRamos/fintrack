import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// Mocked, so the real Prisma Client, the real provider and `server-only` are never loaded.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/fx-rates", () => ({ getRateCoverage: vi.fn(), saveRates: vi.fn() }));
vi.mock("@/lib/fx", () => ({ getExchangeRateProvider: vi.fn(() => ({ source: "fake" })) }));
vi.mock("@/lib/fx/sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fx/sync")>()),
  syncRates: vi.fn(),
}));

import * as route from "@/app/api/cron/fx-rates/route";
import { FxProviderError } from "@/lib/fx/provider";
import { FxSyncError, syncRates, type SyncResult } from "@/lib/fx/sync";

// POST /api/cron/fx-rates (unit 3.2), with the sync mocked. See
// context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md.

const { POST } = route;
const secret = "test-secret-0123456789";
const url = "http://localhost/api/cron/fx-rates";

const result: SyncResult = {
  inserted: 29,
  requests: 1,
  missingQuotes: 0,
  earliest: "2024-12-31",
  latest: "2026-12-09",
  backfillComplete: true,
};

function request(authorization?: string): Request {
  const headers: Record<string, string> = { "ce-id": "run-123" };
  if (authorization) {
    headers.authorization = authorization;
  }
  return new Request(url, { method: "POST", headers });
}

describe("POST /api/cron/fx-rates", () => {
  beforeEach(() => {
    vi.mocked(syncRates).mockReset();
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
    expect(syncRates).not.toHaveBeenCalled();
  });

  test.each([
    ["without a header", undefined],
    ["with a wrong secret", "Bearer wrong-secret"],
  ])("returns 401 %s and does no work", async (_case, header) => {
    const response = await POST(request(header));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { code: "UNAUTHORIZED", message: "Unauthorized." } });
    expect(syncRates).not.toHaveBeenCalled();
  });

  test("returns 200 with the run's result and logs one line", async () => {
    const consoleLog = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.mocked(syncRates).mockResolvedValue(result);
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: result });
    expect(syncRates).toHaveBeenCalledOnce();
    expect(consoleLog).toHaveBeenCalledOnce();
    expect(String(consoleLog.mock.calls[0][0])).toBe(
      "fx-rates: ok (inserted 29, requests 1, missing quotes 0, latest 2026-12-09, backfill done, run run-123)",
    );
  });

  test.each([
    ["provider", new FxProviderError("http", 503), 502, "FX_PROVIDER_FAILED", "FxProviderError http 503"],
    ["database", new Error("connect failed: db.example.internal"), 503, "DATABASE_UNAVAILABLE", "Error"],
    ["unexpected", new TypeError("bad argument https://api.example/x?y"), 500, "FX_SYNC_FAILED", "TypeError"],
  ] as const)("maps a %s failure to %i without details", async (failure, cause, status, code, logged) => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(syncRates).mockRejectedValue(new FxSyncError(failure, { ...result, inserted: 3 }, cause));
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(status);
    const body = await response.text();
    expect(JSON.parse(body).error.code).toBe(code);
    expect(body).not.toMatch(/example|argument/);
    expect(consoleError).toHaveBeenCalledOnce();
    const line = String(consoleError.mock.calls[0][0]);
    expect(line).toContain(`fx-rates: ${failure} failed (${logged}, inserted 3`);
    expect(line).not.toMatch(/example|argument|https/);
  });

  test("an error outside the sync is a 500 logged by name only", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(syncRates).mockRejectedValue(new RangeError("secret detail"));
    const response = await POST(request(`Bearer ${secret}`));
    expect(response.status).toBe(500);
    expect(String(consoleError.mock.calls[0][0])).toBe("fx-rates: failed (RangeError, run run-123)");
  });

  test.each([
    ["success", `Bearer ${secret}`],
    ["refusal", undefined],
  ])("sets Cache-Control: no-store on %s", async (_case, header) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.mocked(syncRates).mockResolvedValue(result);
    const response = await POST(request(header));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
