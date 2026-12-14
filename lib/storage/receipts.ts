import "server-only";

import { createSupabaseServerClient } from "@/lib/auth/server";
import { RECEIPT_TYPES, type ReceiptType, SNIFF_BYTES } from "@/lib/validation/attachment";

// The only code that calls Supabase Storage (unit 2.7), for the private `receipts` bucket. Every call
// uses the signed-in user's own session (createSupabaseServerClient), never a secret key, so Storage's
// own policies check a second time that the path is in the user's folder and that the session met 2FA
// (supabase/storage-receipts.sql). Paths are worked out here from the user ID, the receipt's ID and its
// type; nothing a user sent ever becomes part of one. Errors are logged by name, status and Storage
// code only: never paths, file names, signed URLs, tokens or contents. See
// context/feature-specs/phase-2/2.7-receipt-attachments.md, Data Layer.

export const RECEIPTS_BUCKET = "receipts";

// How long a link that opens a receipt lasts.
export const OPEN_URL_SECONDS = 60;

const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;

export function logStorageError(action: string, error: unknown): void {
  const name = error instanceof Error ? error.name : "UnknownError";
  const details = error as { status?: unknown; code?: unknown; statusCode?: unknown } | null;
  const status = typeof details?.status === "number" ? String(details.status) : "none";
  const rawCode = typeof details?.code === "string" ? details.code : details?.statusCode;
  const code = typeof rawCode === "string" && SAFE_CODE.test(rawCode) ? rawCode : "none";
  console.error(`[storage] ${action} failed: ${name} (${status}, ${code})`);
}

// <user_id>/<id>.<jpg|png|webp|pdf>: the first folder is the owner, as the policies require.
export function receiptPath(userId: string, receipt: { id: string; contentType: ReceiptType }): string {
  return `${userId}/${receipt.id}.${RECEIPT_TYPES[receipt.contentType].extension}`;
}

async function bucket() {
  const supabase = await createSupabaseServerClient();
  return supabase.storage.from(RECEIPTS_BUCKET);
}

// A signed URL the browser sends the file to with a plain PUT (valid 2 hours; it can't overwrite), or
// null when Storage refused.
export async function createUploadUrl(path: string): Promise<string | null> {
  const { data, error } = await (await bucket()).createSignedUploadUrl(path);
  if (error) {
    logStorageError("createUploadUrl", error);
    return null;
  }
  return data.signedUrl;
}

export interface UploadedFile {
  sizeBytes: number;
  firstBytes: Uint8Array;
}

// The stored file's real size and its first bytes, or null when it isn't there (never uploaded, or
// refused) or can't be read.
export async function readUploaded(path: string): Promise<UploadedFile | null> {
  const files = await bucket();
  const info = await files.info(path);
  if (info.error) {
    logStorageError("readUploaded.info", info.error);
    return null;
  }
  const sizeBytes = info.data.size;
  if (typeof sizeBytes !== "number") {
    return null;
  }
  const signed = await files.createSignedUrl(path, OPEN_URL_SECONDS);
  if (signed.error) {
    logStorageError("readUploaded.sign", signed.error);
    return null;
  }
  try {
    const response = await fetch(signed.data.signedUrl, {
      headers: { Range: `bytes=0-${SNIFF_BYTES - 1}` },
      cache: "no-store",
    });
    if (!response.ok) {
      logStorageError("readUploaded.fetch", { name: "FetchError", status: response.status });
      return null;
    }
    // A server that ignores Range sends the whole file (at most 5 MB); only the start is kept.
    const firstBytes = new Uint8Array(await response.arrayBuffer()).slice(0, SNIFF_BYTES);
    return { sizeBytes, firstBytes };
  } catch (error) {
    logStorageError("readUploaded.fetch", error);
    return null;
  }
}

// A link to the file that lasts 60 seconds, or null when Storage refused.
export async function createOpenUrl(path: string): Promise<string | null> {
  const { data, error } = await (await bucket()).createSignedUrl(path, OPEN_URL_SECONDS);
  if (error) {
    logStorageError("createOpenUrl", error);
    return null;
  }
  return data.signedUrl;
}

// Removes these files. True when Storage accepted the request; a file that is already gone counts as
// removed.
export async function removeFiles(paths: readonly string[]): Promise<boolean> {
  if (paths.length === 0) {
    return true;
  }
  const { error } = await (await bucket()).remove([...paths]);
  if (error) {
    logStorageError("removeFiles", error);
    return false;
  }
  return true;
}
