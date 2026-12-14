import { beforeEach, describe, expect, test, vi } from "vitest";

// The receipt actions (unit 2.7) with the session, the data layer, Storage and the clean-up mocked: no
// database, no network. See context/feature-specs/phase-2/2.7-receipt-attachments.md, Server Actions.
vi.mock("@/lib/auth/session", () => ({ getSignedInUser: vi.fn() }));
vi.mock("@/lib/db/attachments", () => ({
  startAttachment: vi.fn(),
  getPendingAttachment: vi.fn(),
  finishAttachment: vi.fn(),
  detachAttachment: vi.fn(),
}));
vi.mock("@/lib/storage/receipts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/storage/receipts")>("@/lib/storage/receipts");
  return {
    receiptPath: actual.receiptPath,
    createUploadUrl: vi.fn(),
    readUploaded: vi.fn(),
    removeFiles: vi.fn(),
  };
});
vi.mock("@/lib/attachments/cleanup", () => ({ removeLeftoverFiles: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn((task: () => unknown) => void task()) }));
vi.mock("server-only", () => ({}));

import { finishReceiptUpload, removeReceipt, startReceiptUpload } from "@/app/(app)/transactions/attachments/actions";
import { removeLeftoverFiles } from "@/lib/attachments/cleanup";
import { getSignedInUser } from "@/lib/auth/session";
import * as data from "@/lib/db/attachments";
import * as storage from "@/lib/storage/receipts";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };
const entryId = "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10";
const receiptId = "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a";
const parent = { kind: "transaction", id: entryId };
const file = { name: "Secret clinic 7c1d.png", contentType: "image/png", sizeBytes: 2048 };
const pending = { id: receiptId, name: "Secret clinic 7c1d.png", contentType: "image/png" as const, sizeBytes: 2048 };
const path = `${user.userId}/${receiptId}.png`;
const uploadUrl = "https://example.supabase.co/storage/v1/object/upload/sign/receipts/x?token=SECRET-TOKEN";
const pngStart = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0, 0, 0, 0]);

const notSignedIn = { error: { code: "NOT_SIGNED_IN", message: "Your session has ended. Sign in again." } };
const notFound = { error: { code: "NOT_FOUND", message: "That receipt or entry no longer exists." } };

function logged(): string {
  return JSON.stringify(vi.mocked(console.error).mock.calls);
}

beforeEach(() => {
  vi.mocked(getSignedInUser).mockReset().mockResolvedValue(user);
  vi.mocked(data.startAttachment).mockReset().mockResolvedValue({ id: receiptId });
  vi.mocked(data.getPendingAttachment).mockReset().mockResolvedValue(pending);
  vi.mocked(data.finishAttachment).mockReset().mockResolvedValue("done");
  vi.mocked(data.detachAttachment).mockReset().mockResolvedValue(true);
  vi.mocked(storage.createUploadUrl).mockReset().mockResolvedValue(uploadUrl);
  vi.mocked(storage.readUploaded).mockReset().mockResolvedValue({ sizeBytes: 1999, firstBytes: pngStart });
  vi.mocked(storage.removeFiles).mockReset().mockResolvedValue(true);
  vi.mocked(removeLeftoverFiles).mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("startReceiptUpload", () => {
  test("refuses a browser without a finished session, before reading anything", async () => {
    vi.mocked(getSignedInUser).mockResolvedValue(null);
    expect(await startReceiptUpload(parent, file)).toEqual(notSignedIn);
    expect(data.startAttachment).not.toHaveBeenCalled();
  });

  test("a malformed entry reads as not found", async () => {
    expect(await startReceiptUpload({ kind: "account", id: entryId }, file)).toEqual(notFound);
    expect(await startReceiptUpload({ kind: "transaction", id: "1" }, file)).toEqual(notFound);
    expect(data.startAttachment).not.toHaveBeenCalled();
  });

  test("refuses a wrong type or size with its message", async () => {
    expect(await startReceiptUpload(parent, { ...file, contentType: "image/svg+xml" })).toEqual({
      error: { code: "INVALID_INPUT", message: "Choose a JPEG, PNG, WebP or PDF file." },
    });
    expect(await startReceiptUpload(parent, { ...file, sizeBytes: 6_000_000 })).toEqual({
      error: { code: "INVALID_INPUT", message: "Choose a file of at most 5 MB." },
    });
    expect(data.startAttachment).not.toHaveBeenCalled();
  });

  test("starts the row with the session's user and the cleaned details, and returns the upload URL", async () => {
    expect(await startReceiptUpload(parent, { ...file, name: " a\u0007.png " })).toEqual({
      data: { id: receiptId, uploadUrl },
    });
    expect(data.startAttachment).toHaveBeenCalledWith(user.userId, parent, {
      name: "a.png",
      contentType: "image/png",
      sizeBytes: 2048,
    });
    // The path is worked out from the session's user, the new ID and the type, never the name.
    expect(storage.createUploadUrl).toHaveBeenCalledWith(path);
    expect(removeLeftoverFiles).toHaveBeenCalledWith(user.userId);
  });

  test("a missing entry, or a full one", async () => {
    vi.mocked(data.startAttachment).mockResolvedValueOnce("missing");
    expect(await startReceiptUpload(parent, file)).toEqual(notFound);
    vi.mocked(data.startAttachment).mockResolvedValueOnce("full");
    expect(await startReceiptUpload({ kind: "transfer", id: entryId }, file)).toEqual({
      error: { code: "FULL", message: "A transfer can have at most 5 receipts." },
    });
    expect(storage.createUploadUrl).not.toHaveBeenCalled();
  });

  test("Storage refusing the URL detaches the row", async () => {
    vi.mocked(storage.createUploadUrl).mockResolvedValue(null);
    expect(await startReceiptUpload(parent, file)).toMatchObject({ error: { code: "UPLOAD_FAILED" } });
    expect(data.detachAttachment).toHaveBeenCalledWith(user.userId, receiptId);
  });

  test("a database failure is UPLOAD_FAILED and logs no details", async () => {
    vi.mocked(data.startAttachment).mockRejectedValue(
      Object.assign(new Error(`insert failed for ${file.name}`), { name: "PrismaClientKnownRequestError", code: "P1001" }),
    );
    expect(await startReceiptUpload(parent, file)).toMatchObject({ error: { code: "UPLOAD_FAILED" } });
    expect(logged()).toContain("P1001");
    expect(logged()).not.toContain("Secret clinic");
  });
});

describe("finishReceiptUpload", () => {
  test("refuses a browser without a finished session, and a malformed ID", async () => {
    vi.mocked(getSignedInUser).mockResolvedValueOnce(null);
    expect(await finishReceiptUpload(receiptId)).toEqual(notSignedIn);
    expect(await finishReceiptUpload("nope")).toEqual(notFound);
    expect(data.getPendingAttachment).not.toHaveBeenCalled();
  });

  test("a receipt that isn't pending (someone else's, finished, expired) is not found", async () => {
    vi.mocked(data.getPendingAttachment).mockResolvedValue(null);
    expect(await finishReceiptUpload(receiptId)).toEqual(notFound);
    expect(storage.readUploaded).not.toHaveBeenCalled();
  });

  test("checks the stored file, then finishes it with its real size", async () => {
    expect(await finishReceiptUpload(receiptId)).toEqual({ data: { receipt: { ...pending, sizeBytes: 1999 } } });
    expect(storage.readUploaded).toHaveBeenCalledWith(path);
    expect(data.finishAttachment).toHaveBeenCalledWith(user.userId, receiptId, 1999);
    expect(storage.removeFiles).not.toHaveBeenCalled();
  });

  test("a file that never arrived: detached and removed", async () => {
    vi.mocked(storage.readUploaded).mockResolvedValue(null);
    expect(await finishReceiptUpload(receiptId)).toMatchObject({ error: { code: "UPLOAD_FAILED" } });
    expect(data.detachAttachment).toHaveBeenCalledWith(user.userId, receiptId);
    expect(storage.removeFiles).toHaveBeenCalledWith([path]);
    expect(data.finishAttachment).not.toHaveBeenCalled();
  });

  test("bytes that aren't the declared type (a renamed HTML file): BAD_FILE, detached and removed", async () => {
    vi.mocked(storage.readUploaded).mockResolvedValue({
      sizeBytes: 300,
      firstBytes: new TextEncoder().encode("<!doctype html>"),
    });
    expect(await finishReceiptUpload(receiptId)).toEqual({
      error: { code: "BAD_FILE", message: "This file isn't a JPEG, PNG, WebP or PDF." },
    });
    expect(storage.removeFiles).toHaveBeenCalledWith([path]);
    expect(data.finishAttachment).not.toHaveBeenCalled();
  });

  test("a stored file over 5 MB or empty is refused", async () => {
    vi.mocked(storage.readUploaded).mockResolvedValueOnce({ sizeBytes: 5_242_881, firstBytes: pngStart });
    expect(await finishReceiptUpload(receiptId)).toEqual({
      error: { code: "BAD_FILE", message: "Choose a file of at most 5 MB." },
    });
    vi.mocked(storage.readUploaded).mockResolvedValueOnce({ sizeBytes: 0, firstBytes: new Uint8Array() });
    expect(await finishReceiptUpload(receiptId)).toMatchObject({ error: { code: "BAD_FILE" } });
    expect(data.finishAttachment).not.toHaveBeenCalled();
  });

  test("the entry filled up meanwhile: FULL, detached and removed", async () => {
    vi.mocked(data.finishAttachment).mockResolvedValue("full");
    expect(await finishReceiptUpload(receiptId)).toMatchObject({ error: { code: "FULL" } });
    expect(data.detachAttachment).toHaveBeenCalled();
    expect(storage.removeFiles).toHaveBeenCalledWith([path]);
  });

  test("never logs the name, path or URL", async () => {
    vi.mocked(storage.readUploaded).mockRejectedValue(new Error(`boom ${path} ${uploadUrl}`));
    expect(await finishReceiptUpload(receiptId)).toMatchObject({ error: { code: "UPLOAD_FAILED" } });
    expect(logged()).not.toContain(user.userId);
    expect(logged()).not.toContain("SECRET-TOKEN");
    expect(logged()).not.toContain("Secret clinic");
  });
});

describe("removeReceipt", () => {
  test("refuses a browser without a finished session, and a malformed ID", async () => {
    vi.mocked(getSignedInUser).mockResolvedValueOnce(null);
    expect(await removeReceipt(receiptId)).toEqual(notSignedIn);
    expect(await removeReceipt(42)).toEqual(notFound);
    expect(data.detachAttachment).not.toHaveBeenCalled();
  });

  test("detaches with the session's user, then removes leftover files after the response", async () => {
    expect(await removeReceipt(receiptId)).toEqual({ data: { id: receiptId } });
    expect(data.detachAttachment).toHaveBeenCalledWith(user.userId, receiptId);
    expect(removeLeftoverFiles).toHaveBeenCalledWith(user.userId);
  });

  test("someone else's or a removed receipt is not found", async () => {
    vi.mocked(data.detachAttachment).mockResolvedValue(false);
    expect(await removeReceipt(receiptId)).toEqual(notFound);
    expect(removeLeftoverFiles).not.toHaveBeenCalled();
  });

  test("a database failure is DELETE_FAILED", async () => {
    vi.mocked(data.detachAttachment).mockRejectedValue(new Error("x"));
    expect(await removeReceipt(receiptId)).toMatchObject({ error: { code: "DELETE_FAILED" } });
  });
});
