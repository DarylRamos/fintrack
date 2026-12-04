import { formatFileSize, RECEIPT_TYPES, type ReceiptType } from "@/lib/validation/attachment";

// Shared text and addresses for the receipts UI (unit 2.7). No hooks or data access.

export interface ReceiptItem {
  id: string;
  name: string;
  contentType: ReceiptType;
  sizeBytes: number;
}

// The address that opens a receipt after checking ownership (app/(app)/transactions/attachments/[id]).
export function receiptHref(id: string): string {
  return `/transactions/attachments/${id}`;
}

// "PDF · 240 KB".
export function receiptMeta(receipt: Pick<ReceiptItem, "contentType" | "sizeBytes">): string {
  return `${RECEIPT_TYPES[receipt.contentType].label} · ${formatFileSize(receipt.sizeBytes)}`;
}

// "1 receipt", "2 receipts".
export function receiptCountText(count: number): string {
  return `${count} ${count === 1 ? "receipt" : "receipts"}`;
}
