import "server-only";

import { isReceiptType, RECEIPTS_PER_ENTRY, type ReceiptFile, type ReceiptParent, type ReceiptType } from "@/lib/validation/attachment";

import { db, type TxClient } from "./client";
import type { Prisma } from "./generated/prisma/client";

// The only code that touches the `attachments` table (unit 2.7): each receipt's metadata. The file is in
// the private Storage bucket `receipts`, handled only by lib/storage/receipts.ts. Every query filters on
// `userId`, which always comes from the verified session, never from input (invariant 3); another
// user's row looks exactly like a missing one.
//
// A receipt's life: started (a row with uploaded_at null, attached to its entry) → finished (the server
// checked the stored file: uploaded_at set) → detached (its entry or the receipt was deleted: both parent
// columns null) → forgotten (its file is gone, so the row is deleted). A row is never deleted before its
// file, so no file is ever lost track of. Rows that never finish are removed after 3 hours, once their
// upload URL (2 hours) can no longer be used. Returns plain values, never Prisma objects. Not cached
// (invariant 9). See context/feature-specs/phase-2/2.7-receipt-attachments.md, Data Layer.

export interface AttachmentView {
  id: string;
  name: string;
  contentType: ReceiptType;
  sizeBytes: number;
}

// A row that lib/attachments/cleanup.ts may remove, with what it needs to work out the file's path.
export interface RemovableAttachment {
  id: string;
  contentType: ReceiptType;
}

// A started upload's row lasts this long: the upload URL lasts 2 hours, plus an hour's margin.
export const PENDING_LIFETIME_MS = 3 * 60 * 60 * 1000;

// At most this many rows are removed per clean-up run; the rest wait for the next.
const REMOVABLE_BATCH = 100;

// As the other modules: a laptop's round trips to the pooler take about 300ms each.
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

const viewFields = { id: true, name: true, contentType: true, sizeBytes: true } as const satisfies Prisma.AttachmentSelect;

type AttachmentRow = Prisma.AttachmentGetPayload<{ select: typeof viewFields }>;

// The check attachments_content_type_allowed keeps every row to the four types; a row outside them
// (impossible) reads as a PDF, which the browser never shows inside the page.
function toView(row: AttachmentRow): AttachmentView {
  return {
    id: row.id,
    name: row.name,
    contentType: isReceiptType(row.contentType) ? row.contentType : "application/pdf",
    sizeBytes: row.sizeBytes,
  };
}

function parentWhere(parent: ReceiptParent): Prisma.AttachmentWhereInput {
  return parent.kind === "transaction" ? { transactionId: parent.id } : { transferId: parent.id };
}

const attached: Prisma.AttachmentWhereInput = { OR: [{ transactionId: { not: null } }, { transferId: { not: null } }] };

const checked: Prisma.AttachmentWhereInput = { uploadedAt: { not: null } };

// The filtered count the transaction and transfer views use for their paperclip (Question E).
export const checkedAttachmentCount = {
  select: { attachments: { where: { uploadedAt: { not: null } } } },
} as const;

function cutoff(now: Date): Date {
  return new Date(now.getTime() - PENDING_LIFETIME_MS);
}

// Rows whose file can be removed: detached ones (a detached row that never finished waits out its upload
// URL too, so a slow upload can't land after its row is gone), and unfinished ones past their lifetime.
function removableWhere(userId: string, now: Date): Prisma.AttachmentWhereInput {
  const old = { createdAt: { lt: cutoff(now) } };
  return {
    userId,
    OR: [
      { transactionId: null, transferId: null, uploadedAt: { not: null } },
      { uploadedAt: null, ...old },
    ],
  };
}

// The entry's finished receipts, oldest first.
export async function listAttachments(userId: string, parent: ReceiptParent): Promise<AttachmentView[]> {
  const rows = await db.attachment.findMany({
    where: { userId, ...parentWhere(parent), ...checked },
    select: viewFields,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map(toView);
}

// One of the user's finished, attached receipts, or null (missing, someone else's, unfinished or
// detached): the only receipts that may be opened.
export async function getAttachment(userId: string, id: string): Promise<AttachmentView | null> {
  const row = await db.attachment.findFirst({ where: { id, userId, ...checked, ...attached }, select: viewFields });
  return row ? toView(row) : null;
}

// One of the user's started, still attached receipts within its lifetime, or null.
export async function getPendingAttachment(userId: string, id: string, now = new Date()): Promise<AttachmentView | null> {
  const row = await db.attachment.findFirst({
    where: { id, userId, uploadedAt: null, createdAt: { gte: cutoff(now) }, ...attached },
    select: viewFields,
  });
  return row ? toView(row) : null;
}

// Locks the entry's row for the rest of the database transaction, so two uploads to the same entry
// count its receipts one after the other, and the entry can't be deleted meanwhile. False when it is
// missing, someone else's, or (for a transaction) a transfer's fee, which has no receipts (Question A).
async function lockParent(tx: TxClient, userId: string, parent: ReceiptParent): Promise<boolean> {
  const rows =
    parent.kind === "transaction"
      ? await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM transactions
          WHERE id = ${parent.id}::uuid AND user_id = ${userId}::uuid AND transfer_id IS NULL
          FOR UPDATE`
      : await tx.$queryRaw<unknown[]>`
          SELECT 1 FROM transfers WHERE id = ${parent.id}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
  return rows.length > 0;
}

async function countChecked(tx: TxClient, userId: string, parent: ReceiptParent): Promise<number> {
  return tx.attachment.count({ where: { userId, ...parentWhere(parent), ...checked } });
}

// Starts a receipt: a row with uploaded_at null, attached to its entry. "missing" when the entry is
// missing, someone else's or a fee; "full" when it already has its 5 receipts.
export async function startAttachment(
  userId: string,
  parent: ReceiptParent,
  file: ReceiptFile,
): Promise<{ id: string } | "missing" | "full"> {
  return db.$transaction(async (tx) => {
    if (!(await lockParent(tx, userId, parent))) {
      return "missing";
    }
    if ((await countChecked(tx, userId, parent)) >= RECEIPTS_PER_ENTRY) {
      return "full";
    }
    const { id } = await tx.attachment.create({
      data: {
        userId,
        ...(parent.kind === "transaction" ? { transactionId: parent.id } : { transferId: parent.id }),
        name: file.name,
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
      },
      select: { id: true },
    });
    return { id };
  }, TRANSACTION_OPTIONS);
}

// Finishes a started receipt once its stored file has been checked, recording the file's real size.
// "missing" when it is no longer pending (finished, detached, past its lifetime, or someone else's);
// "full" when its entry reached 5 receipts meanwhile (counted again here, under the entry's lock).
export async function finishAttachment(
  userId: string,
  id: string,
  sizeBytes: number,
  now = new Date(),
): Promise<"done" | "missing" | "full"> {
  return db.$transaction(async (tx) => {
    const row = await tx.attachment.findFirst({
      where: { id, userId, uploadedAt: null, createdAt: { gte: cutoff(now) }, ...attached },
      select: { transactionId: true, transferId: true },
    });
    if (!row) {
      return "missing";
    }
    const parent: ReceiptParent = row.transactionId
      ? { kind: "transaction", id: row.transactionId }
      : { kind: "transfer", id: row.transferId as string };
    if (!(await lockParent(tx, userId, parent))) {
      return "missing";
    }
    if ((await countChecked(tx, userId, parent)) >= RECEIPTS_PER_ENTRY) {
      return "full";
    }
    const { count } = await tx.attachment.updateMany({
      where: { id, userId, uploadedAt: null, ...parentWhere(parent) },
      data: { uploadedAt: now, sizeBytes },
    });
    return count > 0 ? "done" : "missing";
  }, TRANSACTION_OPTIONS);
}

// Detaches one of the user's attached receipts (finished or not), so its file is removed next. False
// when it is missing, someone else's or already detached.
export async function detachAttachment(userId: string, id: string): Promise<boolean> {
  const { count } = await db.attachment.updateMany({
    where: { id, userId, ...attached },
    data: { transactionId: null, transferId: null },
  });
  return count > 0;
}

// Detaches the receipts of these transactions, inside the caller's database transaction, before they are
// deleted (the key is Restrict, so a forgotten receipt would block the delete rather than lose its file).
export async function detachTransactionAttachments(tx: TxClient, userId: string, transactionIds: readonly string[]): Promise<void> {
  if (transactionIds.length > 0) {
    await tx.attachment.updateMany({
      where: { userId, transactionId: { in: [...transactionIds] } },
      data: { transactionId: null },
    });
  }
}

// The same for every transaction on one account (an account deleted with its history).
export async function detachAccountTransactionAttachments(tx: TxClient, userId: string, accountId: string): Promise<void> {
  await tx.attachment.updateMany({
    where: { userId, transaction: { accountId, userId } },
    data: { transactionId: null },
  });
}

// The same for these transfers.
export async function detachTransferAttachments(tx: TxClient, userId: string, transferIds: readonly string[]): Promise<void> {
  if (transferIds.length > 0) {
    await tx.attachment.updateMany({
      where: { userId, transferId: { in: [...transferIds] } },
      data: { transferId: null },
    });
  }
}

// Up to 100 of the user's rows whose files may be removed (see removableWhere), oldest first.
export async function listRemovable(userId: string, now = new Date()): Promise<RemovableAttachment[]> {
  const rows = await db.attachment.findMany({
    where: removableWhere(userId, now),
    select: { id: true, contentType: true },
    orderBy: { createdAt: "asc" },
    take: REMOVABLE_BATCH,
  });
  return rows.map((row) => ({
    id: row.id,
    contentType: isReceiptType(row.contentType) ? row.contentType : "application/pdf",
  }));
}

// Deletes these rows once their files are gone. The removable condition is applied again, so a row that
// changed meanwhile stays.
export async function forgetAttachments(userId: string, ids: readonly string[], now = new Date()): Promise<void> {
  if (ids.length > 0) {
    await db.attachment.deleteMany({ where: { AND: [removableWhere(userId, now), { id: { in: [...ids] } }] } });
  }
}
