import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

// The receipt open route and the leftover-file clean-up (unit 2.7), with the session, the data layer and
// Storage mocked. See context/feature-specs/phase-2/2.7-receipt-attachments.md.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSessionStatus: vi.fn() }));
vi.mock("@/lib/db/attachments", () => ({
  getAttachment: vi.fn(),
  listRemovable: vi.fn(),
  forgetAttachments: vi.fn(),
}));
vi.mock("@/lib/storage/receipts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/storage/receipts")>("@/lib/storage/receipts");
  return { receiptPath: actual.receiptPath, createOpenUrl: vi.fn(), removeFiles: vi.fn() };
});
vi.mock("@/lib/auth/server", () => ({ createSupabaseServerClient: vi.fn() }));

import { GET } from "@/app/(app)/transactions/attachments/[id]/route";
import { removeLeftoverFiles } from "@/lib/attachments/cleanup";
import { getSessionStatus } from "@/lib/auth/session";
import * as data from "@/lib/db/attachments";
import * as storage from "@/lib/storage/receipts";

const user = { userId: "1b4e28ba-2fa1-41d2-883f-0016d3cca427", email: "owner@example.com", aal: "aal2" as const };
const receiptId = "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a";
const signed = "https://example.supabase.co/storage/v1/object/sign/receipts/x?token=SECRET";

function open(id: string) {
  return GET(new NextRequest(`http://localhost:3000/transactions/attachments/${id}`), {
    params: Promise.resolve({ id }),
  });
}

beforeEach(() => {
  vi.mocked(getSessionStatus).mockReset().mockResolvedValue({ state: "signed-in", user });
  vi.mocked(data.getAttachment)
    .mockReset()
    .mockResolvedValue({ id: receiptId, name: "r.pdf", contentType: "application/pdf", sizeBytes: 10 });
  vi.mocked(data.listRemovable).mockReset().mockResolvedValue([]);
  vi.mocked(data.forgetAttachments).mockReset().mockResolvedValue(undefined);
  vi.mocked(storage.createOpenUrl).mockReset().mockResolvedValue(signed);
  vi.mocked(storage.removeFiles).mockReset().mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /transactions/attachments/<id>", () => {
  test("the owner's receipt: 303 to a 60-second link, never cached, no referrer", async () => {
    const response = await open(receiptId);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(signed);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(data.getAttachment).toHaveBeenCalledWith(user.userId, receiptId);
    expect(storage.createOpenUrl).toHaveBeenCalledWith(`${user.userId}/${receiptId}.pdf`);
  });

  test("a missing or another user's receipt, and a malformed ID, are the same plain 404", async () => {
    vi.mocked(data.getAttachment).mockResolvedValue(null);
    const missing = await open(receiptId);
    const malformed = await open("not-a-uuid");
    for (const response of [missing, malformed]) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).toBe("Not found");
    }
    expect(storage.createOpenUrl).not.toHaveBeenCalled();
  });

  test("signed out goes to sign-in; a session that owes its 2FA code goes to the 2FA step", async () => {
    vi.mocked(getSessionStatus).mockResolvedValueOnce({ state: "signed-out", user: null });
    const signedOut = await open(receiptId);
    expect(signedOut.status).toBe(303);
    expect(signedOut.headers.get("location")).toBe("http://localhost:3000/sign-in");

    vi.mocked(getSessionStatus).mockResolvedValueOnce({ state: "needs-2fa", user });
    const needs2fa = await open(receiptId);
    expect(needs2fa.headers.get("location")).toBe("http://localhost:3000/two-factor");
    expect(data.getAttachment).not.toHaveBeenCalled();
  });

  test("Storage refusing the link is a 502, never the path", async () => {
    vi.mocked(storage.createOpenUrl).mockResolvedValue(null);
    const response = await open(receiptId);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain(user.userId);
  });
});

describe("removeLeftoverFiles", () => {
  const rows = [
    { id: receiptId, contentType: "image/png" as const },
    { id: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10", contentType: "application/pdf" as const },
  ];

  test("nothing to remove: no Storage call", async () => {
    await removeLeftoverFiles(user.userId);
    expect(storage.removeFiles).not.toHaveBeenCalled();
  });

  test("removes the files, then forgets their rows", async () => {
    vi.mocked(data.listRemovable).mockResolvedValue(rows);
    await removeLeftoverFiles(user.userId);
    expect(storage.removeFiles).toHaveBeenCalledWith([
      `${user.userId}/${receiptId}.png`,
      `${user.userId}/7d444840-9dc0-41c8-8f38-8a7b1e2f4a10.pdf`,
    ]);
    expect(data.forgetAttachments).toHaveBeenCalledWith(user.userId, rows.map((row) => row.id));
  });

  test("Storage failing keeps the rows for the next run", async () => {
    vi.mocked(data.listRemovable).mockResolvedValue(rows);
    vi.mocked(storage.removeFiles).mockResolvedValue(false);
    await removeLeftoverFiles(user.userId);
    expect(data.forgetAttachments).not.toHaveBeenCalled();
  });

  test("never throws, and logs no IDs", async () => {
    vi.mocked(data.listRemovable).mockRejectedValue(new Error(`failed for ${user.userId}`));
    await expect(removeLeftoverFiles(user.userId)).resolves.toBeUndefined();
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(user.userId);
  });
});
