import { z } from "zod";

// A receipt's fields (unit 2.7), shared by the file field and the upload code (browser) and the receipt
// actions (server). Holds no secrets. The browser's checks only save a round trip: the server checks
// every value again, then checks the stored file itself (its real size, and its first bytes against
// its type). See context/feature-specs/phase-2/2.7-receipt-attachments.md, Validation.

// The four types, the bucket's allowed MIME types and the check attachments_content_type_allowed.
export const RECEIPT_TYPES = {
  "image/jpeg": { extension: "jpg", label: "JPEG" },
  "image/png": { extension: "png", label: "PNG" },
  "image/webp": { extension: "webp", label: "WebP" },
  "application/pdf": { extension: "pdf", label: "PDF" },
} as const;

export type ReceiptType = keyof typeof RECEIPT_TYPES;

export const RECEIPT_TYPE_LIST = Object.keys(RECEIPT_TYPES) as ReceiptType[];

// 5 MB, the bucket's limit and the check attachments_size_bytes_range (Question C).
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

// Per transaction or transfer (Question C).
export const RECEIPTS_PER_ENTRY = 5;

export const RECEIPT_NAME_MAX_LENGTH = 100;

// What the file field's `accept` lists: the types, plus extensions for browsers that match on them.
export const RECEIPT_ACCEPT = [...RECEIPT_TYPE_LIST, ".jpg", ".jpeg", ".png", ".webp", ".pdf"].join(",");

export const RECEIPT_TYPE_MESSAGE = "Choose a JPEG, PNG, WebP or PDF file.";
export const RECEIPT_EMPTY_MESSAGE = "This file is empty.";
export const RECEIPT_SIZE_MESSAGE = "Choose a file of at most 5 MB.";

export function isReceiptType(value: unknown): value is ReceiptType {
  return typeof value === "string" && Object.hasOwn(RECEIPT_TYPES, value);
}

// A receipt belongs to an income or expense, or to a transfer (Question A); never to a fee, which the
// data layer refuses.
export const RECEIPT_PARENT_KINDS = ["transaction", "transfer"] as const;
export type ReceiptParentKind = (typeof RECEIPT_PARENT_KINDS)[number];

export const receiptParentSchema = z.object({
  kind: z.enum(RECEIPT_PARENT_KINDS),
  id: z.uuid(),
});

export type ReceiptParent = z.infer<typeof receiptParentSchema>;

export const attachmentIdSchema = z.uuid();

export function fullMessage(kind: ReceiptParentKind): string {
  return `A ${kind} can have at most ${RECEIPTS_PER_ENTRY} receipts.`;
}

// Control and format characters (line breaks, tabs, and invisible ones such as a right-to-left override
// that could make "invoice.pdf" display as something else).
const HIDDEN_CHARACTERS = /[\p{Cc}\p{Cf}]/gu;

// The longest extension kept when a long name is shortened.
const MAX_KEPT_EXTENSION = 10;

// A file name for display only: hidden characters removed, trimmed, and at most 100 characters
// (counted as characters, like Postgres's varchar), keeping its extension. Never refused: an empty
// name becomes "Receipt". It never becomes part of a Storage path.
export function cleanReceiptName(raw: string): string {
  const name = raw.replace(HIDDEN_CHARACTERS, "").trim();
  const characters = [...name];
  if (characters.length === 0) {
    return "Receipt";
  }
  if (characters.length <= RECEIPT_NAME_MAX_LENGTH) {
    return name;
  }
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? [...name.slice(dot)] : [];
  const keep = extension.length > 1 && extension.length <= MAX_KEPT_EXTENSION ? extension : [];
  const base = characters.slice(0, characters.length - keep.length).slice(0, RECEIPT_NAME_MAX_LENGTH - keep.length);
  return `${base.join("").trimEnd()}${keep.join("")}`;
}

export const receiptFileSchema = z.object({
  name: z
    .string()
    .max(1_000)
    .transform((value) => cleanReceiptName(value)),
  contentType: z.string().refine(isReceiptType, { message: RECEIPT_TYPE_MESSAGE }),
  sizeBytes: z
    .number({ error: RECEIPT_EMPTY_MESSAGE })
    .int({ error: RECEIPT_SIZE_MESSAGE })
    .min(1, { error: RECEIPT_EMPTY_MESSAGE })
    .max(RECEIPT_MAX_BYTES, { error: RECEIPT_SIZE_MESSAGE }),
});

export type ReceiptFileInput = z.input<typeof receiptFileSchema>;
export type ReceiptFile = { name: string; contentType: ReceiptType; sizeBytes: number };

// Parses a file's details; the type is narrowed to one of the four.
export function parseReceiptFile(input: unknown): { data: ReceiptFile } | { error: string } {
  const parsed = receiptFileSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? RECEIPT_TYPE_MESSAGE };
  }
  return { data: { ...parsed.data, contentType: parsed.data.contentType as ReceiptType } };
}

// The bytes `sniffReceiptType` needs.
export const SNIFF_BYTES = 16;

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return bytes.length >= offset + signature.length && signature.every((byte, index) => bytes[offset + index] === byte);
}

const ascii = (text: string) => [...text].map((character) => character.charCodeAt(0));

// The type a file's first bytes show, or null when they match none of the four. A file is judged by its
// bytes, never its name or the type the browser claimed, so a renamed HTML or SVG file is refused.
export function sniffReceiptType(bytes: Uint8Array): ReceiptType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return "image/webp";
  }
  if (startsWith(bytes, ascii("%PDF-"))) {
    return "application/pdf";
  }
  return null;
}

// "240 KB", "1.2 MB", "820 bytes", for the receipt lists.
export function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) {
    return `${sizeBytes} ${sizeBytes === 1 ? "byte" : "bytes"}`;
  }
  if (sizeBytes < 1024 * 1024) {
    return `${Math.round(sizeBytes / 1024)} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}
