import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// The session helper, the data layer, Next's refresh and redirect are mocked, so no database is touched
// and `server-only` is never loaded. The actions must never call the server refresh (Server Actions); a
// successful delete redirects (owner's UI change of 2026-11-29), and the mock throws a marker as Next's
// `redirect` throws. See
// context/feature-specs/phase-2/2.4-accounts.md, Server Actions.
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
// Unit 2.7: a successful delete removes leftover receipt files after the response.
vi.mock("@/lib/attachments/cleanup", () => ({ removeLeftoverFiles: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn((task: () => unknown) => void task()) }));
vi.mock("@/lib/db/accounts", () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  setAccountArchived: vi.fn(),
  archiveAccount: vi.fn(),
  deleteAccount: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));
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

async function redirectOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(RedirectMarker);
  return (error as RedirectMarker).url;
}

import { refresh } from "next/cache";
import { redirect } from "next/navigation";

import { createAccount, deleteAccount, setAccountArchived, updateAccount } from "@/app/(app)/accounts/actions";
import { getSignedInUser } from "@/lib/auth/session";
import * as data from "@/lib/db/accounts";
import type { AccountView } from "@/lib/db/accounts";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };
const id = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const valid = { name: "Secret wallet 7c1d", kind: "cash", currency: "SGD", openingBalance: "-1,250.5" };
const saved: AccountView = {
  id,
  name: "Secret wallet 7c1d",
  kind: "cash",
  currency: "SGD",
  openingBalance: "-1250.50",
  balance: "-1250.50",
  archived: false,
  transactionCount: 0,
  transferCount: 0,
};
const notSignedIn = { error: { code: "NOT_SIGNED_IN", message: "Your session has ended. Sign in again." } };
const notFound = { error: { code: "NOT_FOUND", message: "That account no longer exists." } };

function logged(): string {
  return JSON.stringify(vi.mocked(console.error).mock.calls);
}

function dbError(): Error {
  // The message can hold values, which must never be logged.
  return Object.assign(new Error("insert failed for Secret wallet 7c1d -1250.50 owner@example.com"), {
    name: "PrismaClientKnownRequestError",
    code: "P1001",
  });
}

beforeEach(() => {
  vi.mocked(getSignedInUser).mockReset().mockResolvedValue(user);
  vi.mocked(data.createAccount).mockReset().mockResolvedValue(saved);
  vi.mocked(data.updateAccount).mockReset().mockResolvedValue(saved);
  vi.mocked(data.setAccountArchived).mockReset().mockResolvedValue(true);
  vi.mocked(data.archiveAccount).mockReset().mockResolvedValue({ pausedRules: 0 });
  vi.mocked(data.deleteAccount).mockReset().mockResolvedValue("deleted");
  vi.mocked(refresh).mockReset();
  vi.mocked(redirect).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  // Only a successful delete, which leaves the page, refreshes (the bell's count, unit 6.2).
  expect(vi.mocked(refresh).mock.calls.length).toBe(vi.mocked(redirect).mock.calls.length);
  vi.restoreAllMocks();
});

describe("createAccount", () => {
  test("refuses a browser without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await createAccount(valid)).toEqual(notSignedIn);
    expect(data.createAccount).not.toHaveBeenCalled();
  });

  test("refuses invalid input with field errors, and saves nothing", async () => {
    expect(await createAccount({ ...valid, name: "", openingBalance: "1.234" })).toEqual({
      error: {
        code: "INVALID_INPUT",
        message: "Check the highlighted fields.",
        fieldErrors: { name: ["Enter a name."], openingBalance: ["SGD amounts have at most 2 decimal places."] },
      },
    });
    expect(data.createAccount).not.toHaveBeenCalled();
  });

  test("saves for the session's user only, with canonical values, and returns the account", async () => {
    expect(await createAccount({ ...valid, id: "x", userId: "someone-else" })).toEqual({ data: saved });
    expect(data.createAccount).toHaveBeenCalledWith(user.userId, {
      name: "Secret wallet 7c1d",
      kind: "cash",
      currency: "SGD",
      openingBalance: "-1250.50",
    });
  });

  test("a duplicate name is a name field error", async () => {
    vi.mocked(data.createAccount).mockResolvedValue({ error: "duplicate" });
    expect(await createAccount(valid)).toEqual({
      error: {
        code: "INVALID_INPUT",
        message: "Check the highlighted fields.",
        fieldErrors: { name: ["You already have an account called that."] },
      },
    });
  });

  test("the 31st account is a form error", async () => {
    vi.mocked(data.createAccount).mockResolvedValue({ error: "limit" });
    expect(await createAccount(valid)).toEqual({
      error: { code: "INVALID_INPUT", message: "You can have up to 30 accounts." },
    });
  });

  test("a failed save returns SAVE_FAILED and logs only the error's name and code", async () => {
    vi.mocked(data.createAccount).mockRejectedValue(dbError());
    expect(await createAccount(valid)).toEqual({
      error: { code: "SAVE_FAILED", message: "Couldn't save this account. Try again." },
    });
    expect(logged()).toContain("[accounts] createAccount failed: PrismaClientKnownRequestError (P1001)");
    expect(logged()).not.toMatch(/Secret|1250|owner@/);
  });
});

describe("updateAccount", () => {
  test("refuses a browser without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await updateAccount(id, valid)).toEqual(notSignedIn);
    expect(data.updateAccount).not.toHaveBeenCalled();
  });

  test("a malformed ID is NOT_FOUND, with no query", async () => {
    expect(await updateAccount("not-a-uuid", valid)).toEqual(notFound);
    expect(data.updateAccount).not.toHaveBeenCalled();
  });

  test("refuses invalid input before the data layer", async () => {
    expect(await updateAccount(id, { ...valid, kind: "savings" })).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { kind: ["Choose a kind of account."] } },
    });
    expect(data.updateAccount).not.toHaveBeenCalled();
  });

  test("updates for the session's user and returns the account", async () => {
    expect(await updateAccount(id, valid)).toEqual({ data: saved });
    expect(data.updateAccount).toHaveBeenCalledWith(user.userId, id, expect.objectContaining({ openingBalance: "-1250.50" }));
  });

  test("a missing or other user's account is NOT_FOUND", async () => {
    vi.mocked(data.updateAccount).mockResolvedValue(null);
    expect(await updateAccount(id, valid)).toEqual(notFound);
  });

  test("a used account's currency change is a currency field error", async () => {
    vi.mocked(data.updateAccount).mockResolvedValue({ error: "currency-in-use" });
    expect(await updateAccount(id, valid)).toMatchObject({
      error: {
        code: "INVALID_INPUT",
        fieldErrors: { currency: ["Transactions, transfers or recurring transactions use this account, so its currency can't change."] },
      },
    });
  });

  test("a duplicate name is a name field error", async () => {
    vi.mocked(data.updateAccount).mockResolvedValue({ error: "duplicate" });
    expect(await updateAccount(id, valid)).toMatchObject({
      error: { fieldErrors: { name: ["You already have an account called that."] } },
    });
  });

  test("a failed update returns SAVE_FAILED with safe logging", async () => {
    vi.mocked(data.updateAccount).mockRejectedValue(dbError());
    expect(await updateAccount(id, valid)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(logged()).not.toMatch(/Secret|1250|owner@/);
  });
});

describe("setAccountArchived", () => {
  test("refuses a browser without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await setAccountArchived(id, true)).toEqual(notSignedIn);
    expect(data.setAccountArchived).not.toHaveBeenCalled();
    expect(data.archiveAccount).not.toHaveBeenCalled();
  });

  test("a malformed ID is NOT_FOUND, and a non-boolean is INVALID_INPUT, with no query", async () => {
    expect(await setAccountArchived("x", true)).toEqual(notFound);
    expect(await setAccountArchived(id, "yes")).toMatchObject({ error: { code: "INVALID_INPUT" } });
    expect(data.setAccountArchived).not.toHaveBeenCalled();
    expect(data.archiveAccount).not.toHaveBeenCalled();
  });

  test("archives (saying how many recurring rules it paused, unit 4.1b) and restores for the session's user", async () => {
    vi.mocked(data.archiveAccount).mockResolvedValue({ pausedRules: 2 });
    expect(await setAccountArchived(id, true)).toEqual({ data: { pausedRules: 2 } });
    expect(await setAccountArchived(id, false)).toEqual({ data: { pausedRules: 0 } });
    expect(data.archiveAccount).toHaveBeenCalledWith(user.userId, id);
    expect(data.setAccountArchived).toHaveBeenCalledExactlyOnceWith(user.userId, id, false);
  });

  test("a missing or other user's account is NOT_FOUND", async () => {
    vi.mocked(data.archiveAccount).mockResolvedValue(null);
    vi.mocked(data.setAccountArchived).mockResolvedValue(false);
    expect(await setAccountArchived(id, true)).toEqual(notFound);
    expect(await setAccountArchived(id, false)).toEqual(notFound);
  });

  test("a failure returns SAVE_FAILED with safe logging", async () => {
    vi.mocked(data.archiveAccount).mockRejectedValue(dbError());
    expect(await setAccountArchived(id, true)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(logged()).toContain("[accounts] setAccountArchived failed: PrismaClientKnownRequestError (P1001)");
  });
});

describe("deleteAccount", () => {
  // The dialog's choices (unit 2.5): the checkbox and the typed name (owner's answers F and F4).
  const keep = { deleteHistory: false, confirmName: null };

  test("refuses a browser without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await deleteAccount(id, keep)).toEqual(notSignedIn);
    expect(data.deleteAccount).not.toHaveBeenCalled();
  });

  test("a malformed ID is NOT_FOUND, with no query", async () => {
    expect(await deleteAccount("x", keep)).toEqual(notFound);
    expect(data.deleteAccount).not.toHaveBeenCalled();
  });

  test("bad choices are the confirmName field error, with no query", async () => {
    for (const options of [
      null,
      "Secret wallet 7c1d",
      { deleteHistory: true, confirmName: 42 },
      { deleteHistory: true, confirmName: "a".repeat(41) },
      { deleteHistory: "yes", confirmName: "Secret wallet 7c1d" },
      { confirmName: "Secret wallet 7c1d" },
    ]) {
      expect(await deleteAccount(id, options)).toMatchObject({
        error: { code: "INVALID_INPUT", fieldErrors: { confirmName: ["Type the account's name to confirm."] } },
      });
    }
    expect(data.deleteAccount).not.toHaveBeenCalled();
  });

  test("passes the choices through, the name trimmed, for the session's user, then goes to the list", async () => {
    const all = { deleteHistory: true, confirmName: "  secret wallet 7c1d " };
    expect(await redirectOf(deleteAccount(id, all))).toBe("/accounts?done=deleted-all");
    expect(data.deleteAccount).toHaveBeenCalledWith(user.userId, id, {
      deleteHistory: true,
      confirmName: "secret wallet 7c1d",
    });

    const hide = { deleteHistory: false, confirmName: "Secret wallet 7c1d" };
    expect(await redirectOf(deleteAccount(id, hide))).toBe("/accounts?done=deleted");
    expect(data.deleteAccount).toHaveBeenLastCalledWith(user.userId, id, hide);

    expect(await redirectOf(deleteAccount(id, keep))).toBe("/accounts?done=deleted");
    expect(data.deleteAccount).toHaveBeenLastCalledWith(user.userId, id, keep);
  });

  test("maps each answer to its result", async () => {
    vi.mocked(data.deleteAccount).mockResolvedValue("missing");
    expect(await deleteAccount(id, keep)).toEqual(notFound);

    vi.mocked(data.deleteAccount).mockResolvedValue("in-use");
    expect(await deleteAccount(id, keep)).toEqual({
      error: {
        code: "IN_USE",
        message: "Transactions use this account. Archive it first to delete it with its transactions.",
      },
    });

    vi.mocked(data.deleteAccount).mockResolvedValue("confirm");
    expect(await deleteAccount(id, { deleteHistory: false, confirmName: "wrong" })).toEqual({
      error: {
        code: "INVALID_INPUT",
        message: "Check the highlighted fields.",
        fieldErrors: { confirmName: ["Type the account's name to confirm."] },
      },
    });
  });

  test("a failure returns DELETE_FAILED and logs nothing about the account", async () => {
    vi.mocked(data.deleteAccount).mockRejectedValue(dbError());
    expect(await deleteAccount(id, { deleteHistory: true, confirmName: "Secret wallet 7c1d" })).toEqual({
      error: { code: "DELETE_FAILED", message: "Couldn't delete this account. Try again." },
    });
    expect(logged()).toContain("[accounts] deleteAccount failed: PrismaClientKnownRequestError (P1001)");
    expect(logged()).not.toMatch(/Secret|1250|owner@|3f9a2c1e/);
  });
});
