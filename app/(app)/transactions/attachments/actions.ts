"use server";

import { after } from "next/server";

import { type ActionResult, failure, logActionError } from "@/lib/actions/result";
import { removeLeftoverFiles } from "@/lib/attachments/cleanup";
import { getSignedInUser } from "@/lib/auth/session";
import * as attachments from "@/lib/db/attachments";
import { createUploadUrl, readUploaded, receiptPath, removeFiles } from "@/lib/storage/receipts";
import {
  attachmentIdSchema,
  fullMessage,
  parseReceiptFile,
  RECEIPT_MAX_BYTES,
  RECEIPT_SIZE_MESSAGE,
  receiptParentSchema,
  sniffReceiptType,
} from "@/lib/validation/attachment";

// Adding and removing a receipt (unit 2.7). The file never passes through these actions: Vercel refuses
// request bodies over 4.5 MB, so the browser sends it straight to Storage through a signed upload URL.
// 1. startReceiptUpload checks the details and the entry, records a pending row, and returns the URL.
// 2. The browser PUTs the file to that URL.
// 3. finishReceiptUpload checks the stored file itself, its real size and its first bytes against its
//    type, and only then counts it. A file that fails is removed.
// Each is a public endpoint: a session that finished 2FA first (invariant 6), then Zod, then the data
// layer with the session's user ID (never one from input). Never logs file names, sizes, paths, URLs or
// IDs. Leftover files are removed after the response (`after`), so a slow Storage never slows the user.
// See context/feature-specs/phase-2/2.7-receipt-attachments.md, Server Actions.

export type ReceiptErrorCode =
  | "NOT_SIGNED_IN"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "FULL"
  | "BAD_FILE"
  | "UPLOAD_FAILED"
  | "DELETE_FAILED";

const MESSAGES: Record<Exclude<ReceiptErrorCode, "INVALID_INPUT" | "FULL">, string> = {
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  NOT_FOUND: "That receipt or entry no longer exists.",
  BAD_FILE: "This file isn't a JPEG, PNG, WebP or PDF.",
  UPLOAD_FAILED: "Couldn't upload this file. Try again.",
  DELETE_FAILED: "Couldn't remove this receipt. Try again.",
};

export interface ReceiptView {
  id: string;
  name: string;
  contentType: attachments.AttachmentView["contentType"];
  sizeBytes: number;
}

export type StartReceiptResult = ActionResult<{ id: string; uploadUrl: string }, ReceiptErrorCode>;
export type FinishReceiptResult = ActionResult<{ receipt: ReceiptView }, ReceiptErrorCode>;
export type RemoveReceiptResult = ActionResult<{ id: string }, ReceiptErrorCode>;

function receiptFailure(code: keyof typeof MESSAGES) {
  return failure(code, MESSAGES[code]);
}

function cleanUpLater(userId: string): void {
  after(() => removeLeftoverFiles(userId));
}

export async function startReceiptUpload(parent: unknown, file: unknown): Promise<StartReceiptResult> {
  const user = await getSignedInUser();
  if (!user) {
    return receiptFailure("NOT_SIGNED_IN");
  }
  const parsedParent = receiptParentSchema.safeParse(parent);
  if (!parsedParent.success) {
    return receiptFailure("NOT_FOUND");
  }
  const parsedFile = parseReceiptFile(file);
  if ("error" in parsedFile) {
    return failure("INVALID_INPUT", parsedFile.error);
  }

  try {
    const started = await attachments.startAttachment(user.userId, parsedParent.data, parsedFile.data);
    if (started === "missing") {
      return receiptFailure("NOT_FOUND");
    }
    if (started === "full") {
      return failure("FULL", fullMessage(parsedParent.data.kind));
    }
    cleanUpLater(user.userId);
    const uploadUrl = await createUploadUrl(
      receiptPath(user.userId, { id: started.id, contentType: parsedFile.data.contentType }),
    );
    if (!uploadUrl) {
      await attachments.detachAttachment(user.userId, started.id);
      return receiptFailure("UPLOAD_FAILED");
    }
    return { data: { id: started.id, uploadUrl } };
  } catch (error) {
    logActionError("attachments", "startReceiptUpload", error);
    return receiptFailure("UPLOAD_FAILED");
  }
}

export async function finishReceiptUpload(id: unknown): Promise<FinishReceiptResult> {
  const user = await getSignedInUser();
  if (!user) {
    return receiptFailure("NOT_SIGNED_IN");
  }
  const parsedId = attachmentIdSchema.safeParse(id);
  if (!parsedId.success) {
    return receiptFailure("NOT_FOUND");
  }

  try {
    const pending = await attachments.getPendingAttachment(user.userId, parsedId.data);
    if (!pending) {
      return receiptFailure("NOT_FOUND");
    }
    const path = receiptPath(user.userId, pending);
    // Detaches the row and removes whatever was stored, so nothing half-done stays.
    const discard = async () => {
      await attachments.detachAttachment(user.userId, pending.id);
      await removeFiles([path]);
    };

    const stored = await readUploaded(path);
    if (!stored) {
      await discard();
      return receiptFailure("UPLOAD_FAILED");
    }
    if (stored.sizeBytes < 1 || stored.sizeBytes > RECEIPT_MAX_BYTES) {
      await discard();
      return failure("BAD_FILE", RECEIPT_SIZE_MESSAGE);
    }
    if (sniffReceiptType(stored.firstBytes) !== pending.contentType) {
      await discard();
      return receiptFailure("BAD_FILE");
    }

    const finished = await attachments.finishAttachment(user.userId, pending.id, stored.sizeBytes);
    if (finished === "missing") {
      await removeFiles([path]);
      return receiptFailure("NOT_FOUND");
    }
    if (finished === "full") {
      await discard();
      return failure("FULL", "This entry already has 5 receipts.");
    }
    return { data: { receipt: { ...pending, sizeBytes: stored.sizeBytes } } };
  } catch (error) {
    logActionError("attachments", "finishReceiptUpload", error);
    return receiptFailure("UPLOAD_FAILED");
  }
}

export async function removeReceipt(id: unknown): Promise<RemoveReceiptResult> {
  const user = await getSignedInUser();
  if (!user) {
    return receiptFailure("NOT_SIGNED_IN");
  }
  const parsedId = attachmentIdSchema.safeParse(id);
  if (!parsedId.success) {
    return receiptFailure("NOT_FOUND");
  }

  let detached: boolean;
  try {
    detached = await attachments.detachAttachment(user.userId, parsedId.data);
  } catch (error) {
    logActionError("attachments", "removeReceipt", error);
    return receiptFailure("DELETE_FAILED");
  }
  if (!detached) {
    return receiptFailure("NOT_FOUND");
  }
  cleanUpLater(user.userId);
  return { data: { id: parsedId.data } };
}
