import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// The session helper, the data layer and Next's redirect are mocked, so no database is touched and
// `server-only` is never loaded. `redirect` throws in Next.js; the mock throws a marker the same way.
// See context/feature-specs/phase-2/2.5-transfers.md, Server Actions.
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
// Unit 2.7: a successful delete removes leftover receipt files after the response.
vi.mock("@/lib/attachments/cleanup", () => ({ removeLeftoverFiles: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn((task: () => unknown) => void task()) }));
vi.mock("@/lib/db/transfers", () => ({
  createTransfer: vi.fn(),
  updateTransfer: vi.fn(),
  deleteTransfer: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new RedirectMarker(url);
  }),
  refresh: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));

class RedirectMarker extends Error {
  constructor(readonly url: string) {
    super("redirect");
  }
}

import { createTransfer, deleteTransfer, updateTransfer } from "@/app/(app)/transactions/transfers/actions";
import { getSignedInUser } from "@/lib/auth/session";
import * as data from "@/lib/db/transfers";
import type { TransferView } from "@/lib/db/transfers";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };
const id = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";
const fromId = "3f9a2c1e-6b4d-4e8f-a1c2-9d8e7f6a5b4c";
const toId = "5b1d0a3c-2e4f-4a6b-8c9d-0e1f2a3b4c5d";
const valid = {
  fromAccountId: fromId,
  toAccountId: toId,
  fromCurrency: "SGD",
  toCurrency: "SGD",
  amount: "1,234.5",
  toAmount: "",
  fee: " 0.5 ",
  occurredOn: "2026-11-27",
  note: " Secret note 4b7e ",
};
const saved: TransferView = {
  id,
  sent: { account: { id: fromId, name: "Cash", archived: false, deleted: false }, amount: "1234.50", currency: "SGD" },
  received: { account: { id: toId, name: "Bank", archived: false, deleted: false }, amount: "1234.50", currency: "SGD" },
  fee: { transactionId: "0c1e9c55-7a0d-4f7f-b5a5-8f51d6f1e0a2", amount: "0.50" },
  occurredOn: "2026-11-27",
  note: "Secret note 4b7e",
  attachmentCount: 0,
  createdAt: "2026-11-27T10:00:00.000Z",
};

function logged(): string {
  return JSON.stringify(vi.mocked(console.error).mock.calls);
}

async function redirectOf(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(RedirectMarker);
  return (error as RedirectMarker).url;
}

function dbError(): Error {
  // Prisma errors carry a P#### code; the message can hold values, which must never be logged.
  return Object.assign(new Error("insert failed for Secret note 4b7e 1234.50 Cash owner@example.com"), {
    name: "PrismaClientKnownRequestError",
    code: "P1001",
  });
}

beforeEach(() => {
  vi.mocked(getSignedInUser).mockReset().mockResolvedValue(user);
  vi.mocked(data.createTransfer).mockReset().mockResolvedValue(saved);
  vi.mocked(data.updateTransfer).mockReset().mockResolvedValue(saved);
  vi.mocked(data.deleteTransfer).mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

const notSignedIn = { error: { code: "NOT_SIGNED_IN", message: "Your session has ended. Sign in again." } };
const notFound = { error: { code: "NOT_FOUND", message: "That transfer no longer exists." } };
const canonical = {
  fromAccountId: fromId,
  toAccountId: toId,
  fromCurrency: "SGD",
  toCurrency: "SGD",
  amount: "1234.50",
  toAmount: "1234.50",
  fee: "0.50",
  occurredOn: "2026-11-27",
  note: "Secret note 4b7e",
};

describe("createTransfer", () => {
  test("refuses a browser without a finished session", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await createTransfer(valid)).toEqual(notSignedIn);
    expect(data.createTransfer).not.toHaveBeenCalled();
  });

  test("refuses invalid input with every field error, and saves nothing", async () => {
    expect(await createTransfer({ ...valid, toAccountId: fromId, amount: "12.345", fee: "abc" })).toEqual({
      error: {
        code: "INVALID_INPUT",
        message: "Check the highlighted fields.",
        fieldErrors: {
          toAccountId: ["Choose two different accounts."],
          amount: ["SGD amounts have at most 2 decimal places."],
          fee: ["Enter a fee, such as 1.50, or leave it empty."],
        },
      },
    });
    expect(data.createTransfer).not.toHaveBeenCalled();
  });

  test("saves for the session's user only, with canonical values, and returns the ID", async () => {
    expect(await createTransfer({ ...valid, userId: "someone-else", id: "x" })).toEqual({ data: { id } });
    expect(data.createTransfer).toHaveBeenCalledWith(user.userId, canonical);
  });

  test("a side refused by the database is a field error on that side", async () => {
    vi.mocked(data.createTransfer).mockResolvedValue({ error: "from" });
    expect(await createTransfer(valid)).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { fromAccountId: ["Choose an account from the list."] } },
    });
    vi.mocked(data.createTransfer).mockResolvedValue({ error: "to" });
    expect(await createTransfer(valid)).toMatchObject({
      error: { code: "INVALID_INPUT", fieldErrors: { toAccountId: ["Choose an account from the list."] } },
    });
  });

  test("a failure returns SAVE_FAILED and logs nothing about the transfer", async () => {
    vi.mocked(data.createTransfer).mockRejectedValue(dbError());
    expect(await createTransfer(valid)).toEqual({
      error: { code: "SAVE_FAILED", message: "Couldn't save this transfer. Try again." },
    });
    expect(logged()).toContain("[transfers] createTransfer failed: PrismaClientKnownRequestError (P1001)");
    expect(logged()).not.toMatch(/Secret|1234|Cash|owner@|3f9a2c1e|5b1d0a3c/);
  });
});

describe("updateTransfer", () => {
  test("refuses a signed-out browser, a malformed ID and bad input before the data layer", async () => {
    vi.mocked(getSignedInUser).mockResolvedValueOnce(null);
    expect(await updateTransfer(id, valid)).toEqual(notSignedIn);
    expect(await updateTransfer("x", valid)).toEqual(notFound);
    expect(await updateTransfer(id, { ...valid, amount: "" })).toMatchObject({ error: { code: "INVALID_INPUT" } });
    expect(data.updateTransfer).not.toHaveBeenCalled();
  });

  test("saves for the session's user and returns the ID", async () => {
    expect(await updateTransfer(id, valid)).toEqual({ data: { id } });
    expect(data.updateTransfer).toHaveBeenCalledWith(user.userId, id, canonical);
  });

  test("maps missing, incomplete and refused", async () => {
    vi.mocked(data.updateTransfer).mockResolvedValue(null);
    expect(await updateTransfer(id, valid)).toEqual(notFound);

    vi.mocked(data.updateTransfer).mockResolvedValue("incomplete");
    expect(await updateTransfer(id, valid)).toEqual({
      error: {
        code: "INCOMPLETE",
        message: "One side of this transfer belonged to a deleted account, so it can't be edited. You can delete it.",
      },
    });

    vi.mocked(data.updateTransfer).mockResolvedValue({ error: "to" });
    expect(await updateTransfer(id, valid)).toMatchObject({
      error: { fieldErrors: { toAccountId: ["Choose an account from the list."] } },
    });
  });

  test("a failure returns SAVE_FAILED and logs nothing about the transfer", async () => {
    vi.mocked(data.updateTransfer).mockRejectedValue(dbError());
    expect(await updateTransfer(id, valid)).toMatchObject({ error: { code: "SAVE_FAILED" } });
    expect(logged()).not.toMatch(/Secret|1234|Cash|owner@|7d444840/);
  });
});

describe("deleteTransfer", () => {
  test("refuses a signed-out browser and a malformed ID before the data layer", async () => {
    vi.mocked(getSignedInUser).mockResolvedValueOnce(null);
    expect(await deleteTransfer(id)).toEqual(notSignedIn);
    expect(await deleteTransfer("x")).toEqual(notFound);
    expect(data.deleteTransfer).not.toHaveBeenCalled();
  });

  test("deletes for the session's user, then goes to the list with its message", async () => {
    expect(await redirectOf(deleteTransfer(id))).toBe("/transactions?done=transfer-deleted");
    expect(data.deleteTransfer).toHaveBeenCalledWith(user.userId, id);
  });

  test("a missing transfer is NOT_FOUND; a failure is DELETE_FAILED, logged without details", async () => {
    vi.mocked(data.deleteTransfer).mockResolvedValue(false);
    expect(await deleteTransfer(id)).toEqual(notFound);
    vi.mocked(data.deleteTransfer).mockRejectedValue(dbError());
    expect(await deleteTransfer(id)).toEqual({
      error: { code: "DELETE_FAILED", message: "Couldn't delete this transfer. Try again." },
    });
    expect(logged()).toContain("[transfers] deleteTransfer failed: PrismaClientKnownRequestError (P1001)");
    expect(logged()).not.toMatch(/Secret|7d444840/);
  });

  test("only a delete, which leaves the page, calls the server refresh() (unit 6.2)", async () => {
    const cache = await import("next/cache");
    await createTransfer(valid);
    await updateTransfer(id, valid);
    expect(cache.refresh).not.toHaveBeenCalled();
    await redirectOf(deleteTransfer(id));
    expect(cache.refresh).toHaveBeenCalledTimes(1);
  });
});
