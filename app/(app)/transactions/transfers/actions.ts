"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { type ActionError, type ActionResult, failure, type FieldErrors, logActionError } from "@/lib/actions/result";
import { removeLeftoverFiles } from "@/lib/attachments/cleanup";
import { getSignedInUser } from "@/lib/auth/session";
import * as transfers from "@/lib/db/transfers";
import { TRANSFER_ACCOUNT_MESSAGE, transferIdSchema, transferSchema } from "@/lib/validation/transfer";

// Adding, changing and deleting a transfer between the user's own accounts (unit 2.5). Each is a public
// endpoint: a session that finished 2FA first (invariant 6), then Zod, then the data layer with the
// session's user ID (never one from input). Adding and editing happen in dialogs, so they return the ID
// and the page refreshes itself (only a delete calls the server `refresh()`, unit 6.2); deleting redirects to the list with a
// short-lived `done` value, outside every `try`. A side's account that isn't the user's, in that side's
// currency, is a field error. Never logs amounts, currencies, account names, notes, dates or IDs. See
// context/feature-specs/phase-2/2.5-transfers.md, Server Actions.

export type TransferErrorCode =
  | "NOT_SIGNED_IN"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "INCOMPLETE"
  | "SAVE_FAILED"
  | "DELETE_FAILED";

const MESSAGES: Record<TransferErrorCode, string> = {
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  INVALID_INPUT: "Check the highlighted fields.",
  NOT_FOUND: "That transfer no longer exists.",
  INCOMPLETE: "One side of this transfer belonged to a deleted account, so it can't be edited. You can delete it.",
  SAVE_FAILED: "Couldn't save this transfer. Try again.",
  DELETE_FAILED: "Couldn't delete this transfer. Try again.",
};

// On success `deleteTransfer` redirects, so it only ever returns an error.
export type TransferActionResult = ActionError<TransferErrorCode>;

export type SaveTransferResult = ActionResult<{ id: string }, TransferErrorCode>;

function transferFailure(code: TransferErrorCode, fieldErrors?: FieldErrors): TransferActionResult {
  return failure(code, MESSAGES[code], fieldErrors);
}

function sideRefused(refused: transfers.TransferRefused): TransferActionResult {
  return refused.error === "from"
    ? transferFailure("INVALID_INPUT", { fromAccountId: [TRANSFER_ACCOUNT_MESSAGE] })
    : transferFailure("INVALID_INPUT", { toAccountId: [TRANSFER_ACCOUNT_MESSAGE] });
}

export async function createTransfer(input: unknown): Promise<SaveTransferResult> {
  const user = await getSignedInUser();
  if (!user) {
    return transferFailure("NOT_SIGNED_IN");
  }
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) {
    return transferFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  let created: Awaited<ReturnType<typeof transfers.createTransfer>>;
  try {
    created = await transfers.createTransfer(user.userId, parsed.data);
  } catch (error) {
    logActionError("transfers", "createTransfer", error);
    return transferFailure("SAVE_FAILED");
  }
  if ("error" in created) {
    return sideRefused(created);
  }
  return { data: { id: created.id } };
}

export async function updateTransfer(id: unknown, input: unknown): Promise<SaveTransferResult> {
  const user = await getSignedInUser();
  if (!user) {
    return transferFailure("NOT_SIGNED_IN");
  }
  const parsedId = transferIdSchema.safeParse(id);
  if (!parsedId.success) {
    return transferFailure("NOT_FOUND");
  }
  const parsed = transferSchema.safeParse(input);
  if (!parsed.success) {
    return transferFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  let updated: Awaited<ReturnType<typeof transfers.updateTransfer>>;
  try {
    updated = await transfers.updateTransfer(user.userId, parsedId.data, parsed.data);
  } catch (error) {
    logActionError("transfers", "updateTransfer", error);
    return transferFailure("SAVE_FAILED");
  }
  if (updated === null) {
    return transferFailure("NOT_FOUND");
  }
  if (updated === "incomplete") {
    return transferFailure("INCOMPLETE");
  }
  if ("error" in updated) {
    return sideRefused(updated);
  }
  return { data: { id: updated.id } };
}

export async function deleteTransfer(id: unknown): Promise<TransferActionResult> {
  const user = await getSignedInUser();
  if (!user) {
    return transferFailure("NOT_SIGNED_IN");
  }
  const parsedId = transferIdSchema.safeParse(id);
  if (!parsedId.success) {
    return transferFailure("NOT_FOUND");
  }

  let deleted: boolean;
  try {
    deleted = await transfers.deleteTransfer(user.userId, parsedId.data);
  } catch (error) {
    logActionError("transfers", "deleteTransfer", error);
    return transferFailure("DELETE_FAILED");
  }
  if (!deleted) {
    return transferFailure("NOT_FOUND");
  }
  // Its receipts were detached with it; their files go after the response (unit 2.7).
  after(() => removeLeftoverFiles(user.userId));
  // The layout doesn't re-render on a redirect: this re-reads the bell, whose alerts went with it (unit 6.2).
  refresh();
  redirect("/transactions?done=transfer-deleted");
}
