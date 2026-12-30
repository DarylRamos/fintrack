import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// The session helper, the data layer and Next's redirect are mocked, so no database is touched and
// `server-only` is never loaded. See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Modules.
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
vi.mock("@/lib/db/budgets", () => ({
  createBudget: vi.fn(),
  updateBudget: vi.fn(),
  deleteBudget: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectMarker(url);
  }),
}));

class RedirectMarker extends Error {
  constructor(readonly url: string) {
    super("redirect");
  }
}

import { createBudget, deleteBudget, updateBudget } from "@/app/(app)/budgets/actions";
import { getSignedInUser } from "@/lib/auth/session";
import * as data from "@/lib/db/budgets";
import type { BudgetView } from "@/lib/db/budgets";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };
const id = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";
const categoryId = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const valid = { categoryId, amount: "400", currency: "SGD", alertPercent: "80", repeats: false };
const view: BudgetView = { id, category: { id: categoryId, name: "Groceries" }, limit: "400.00", currency: "SGD", alertPercent: 80, repeats: false };

function logged(): string {
  return JSON.stringify(vi.mocked(console.error).mock.calls);
}

async function redirectOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof RedirectMarker) {
      return error.url;
    }
    throw error;
  }
  throw new Error("expected a redirect");
}

beforeEach(() => {
  // Already January in Singapore: each write applies from the app's month on (unit 6.5).
  vi.useFakeTimers({ now: new Date("2026-12-31T16:30:00Z") });
  vi.mocked(getSignedInUser).mockReset().mockResolvedValue(user);
  vi.mocked(data.createBudget).mockReset().mockResolvedValue(view);
  vi.mocked(data.updateBudget).mockReset().mockResolvedValue(view);
  vi.mocked(data.deleteBudget).mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createBudget", () => {
  test("refuses without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await createBudget(valid)).toMatchObject({ error: { code: "NOT_SIGNED_IN" } });
    expect(data.createBudget).not.toHaveBeenCalled();
  });

  test("refuses invalid input with field errors, and saves nothing", async () => {
    expect(await createBudget({ ...valid, alertPercent: "0" })).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { alertPercent: ["Enter a whole percent from 1 to 100."] } },
    });
    expect(await createBudget({ ...valid, amount: "0" })).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { amount: ["Enter an amount above 0."] } },
    });
    expect(data.createBudget).not.toHaveBeenCalled();
  });

  test("saves the parsed values for the session's user and returns the ID", async () => {
    expect(await createBudget({ ...valid, userId: "someone-else" })).toEqual({ data: { id } });
    expect(data.createBudget).toHaveBeenCalledWith(
      user.userId,
      { categoryId, amount: "400.00", currency: "SGD", alertPercent: 80, repeats: false },
      "2027-01",
    );
  });

  test.each([
    ["category", { categoryId: ["Choose a category from the list."] }],
    ["taken", { categoryId: ["This category already has a budget."] }],
  ] as const)("a refused %s is a Category field error", async (refusal, fieldErrors) => {
    vi.mocked(data.createBudget).mockResolvedValue({ error: refusal });
    expect(await createBudget(valid)).toMatchObject({ error: { code: "INVALID_INPUT", fieldErrors } });
  });

  test("a currency the profile has left asks for a reload", async () => {
    vi.mocked(data.createBudget).mockResolvedValue({ error: "currency" });
    expect(await createBudget(valid)).toEqual({
      error: { code: "CURRENCY_CHANGED", message: "Your preferred currency changed. Reload the page and try again." },
    });
  });

  test("a failed save logs only the error's name and Prisma code", async () => {
    vi.mocked(data.createBudget).mockRejectedValue(Object.assign(new Error(`Groceries ${categoryId}`), { code: "P1001" }));
    expect(await createBudget(valid)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(logged()).toContain("(P1001)");
    for (const secret of ["Groceries", categoryId, user.userId, "400"]) {
      expect(logged()).not.toContain(secret);
    }
  });
});

describe("updateBudget", () => {
  test("a malformed ID is not found, and nothing is read", async () => {
    expect(await updateBudget("nope", valid)).toMatchObject({ error: { code: "NOT_FOUND" } });
    expect(data.updateBudget).not.toHaveBeenCalled();
  });

  test("another user's or a missing budget is not found", async () => {
    vi.mocked(data.updateBudget).mockResolvedValue(null);
    expect(await updateBudget(id, valid)).toMatchObject({ error: { code: "NOT_FOUND", message: "This budget no longer exists." } });
  });

  test("saves for the session's user", async () => {
    expect(await updateBudget(id, valid)).toEqual({ data: { id } });
    expect(data.updateBudget).toHaveBeenCalledWith(user.userId, id, expect.objectContaining({ amount: "400.00" }), "2027-01");
  });
});

describe("deleteBudget", () => {
  test("redirects with a done value", async () => {
    expect(await redirectOf(deleteBudget(id))).toBe("/budgets?done=deleted");
    expect(data.deleteBudget).toHaveBeenCalledWith(user.userId, id, "2027-01");
  });

  test("a missing budget is not found", async () => {
    vi.mocked(data.deleteBudget).mockResolvedValue(false);
    expect(await deleteBudget(id)).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});
