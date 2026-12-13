import { describe, expect, test, vi } from "vitest";

// The upload helper imports the receipt actions; they're never called here.
vi.mock("@/app/(app)/transactions/attachments/actions", () => ({
  startReceiptUpload: vi.fn(),
  finishReceiptUpload: vi.fn(),
  removeReceipt: vi.fn(),
}));

import { checkReceiptFile, receiptTypeOf } from "@/components/attachments/receipt-upload";
import {
  cleanReceiptName,
  formatFileSize,
  fullMessage,
  parseReceiptFile,
  RECEIPT_MAX_BYTES,
  receiptParentSchema,
  sniffReceiptType,
} from "@/lib/validation/attachment";

// A receipt's details and type checks (unit 2.7). See context/feature-specs/phase-2/2.7-receipt-attachments.md,
// Validation.

const bytes = (...values: number[]) => new Uint8Array(values);
const ascii = (text: string) => new Uint8Array([...text].map((character) => character.charCodeAt(0)));

describe("cleanReceiptName", () => {
  test("keeps an ordinary name", () => {
    expect(cleanReceiptName("Grab receipt 12 Nov.pdf")).toBe("Grab receipt 12 Nov.pdf");
  });

  test("removes control and invisible format characters, then trims", () => {
    expect(cleanReceiptName("  a\tb\nc.png  ")).toBe("abc.png");
    // A right-to-left override would show "invoice‮fdp.exe" as something else.
    expect(cleanReceiptName("invoice‮fdp.png")).toBe("invoicefdp.png");
  });

  test("an empty name becomes Receipt", () => {
    expect(cleanReceiptName("")).toBe("Receipt");
    expect(cleanReceiptName(" ​ ")).toBe("Receipt");
  });

  test("shortens to 100 characters, keeping the extension", () => {
    const long = `${"x".repeat(150)}.jpeg`;
    const cleaned = cleanReceiptName(long);
    expect([...cleaned]).toHaveLength(100);
    expect(cleaned.endsWith(".jpeg")).toBe(true);
  });

  test("counts characters, not UTF-16 units", () => {
    const emoji = `${"🧾".repeat(120)}.png`;
    const cleaned = cleanReceiptName(emoji);
    expect([...cleaned]).toHaveLength(100);
    expect(cleaned.endsWith(".png")).toBe(true);
  });

  test("a long name with no usable extension is cut", () => {
    expect([...cleanReceiptName("y".repeat(140))]).toHaveLength(100);
  });
});

describe("parseReceiptFile", () => {
  test("accepts the four types between 1 byte and 5 MB", () => {
    for (const contentType of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) {
      expect(parseReceiptFile({ name: "r", contentType, sizeBytes: 1 })).toEqual({
        data: { name: "r", contentType, sizeBytes: 1 },
      });
    }
    expect("data" in parseReceiptFile({ name: "r.png", contentType: "image/png", sizeBytes: RECEIPT_MAX_BYTES })).toBe(true);
  });

  test("refuses other types, empty files and files over 5 MB, with their messages", () => {
    expect(parseReceiptFile({ name: "r.svg", contentType: "image/svg+xml", sizeBytes: 10 })).toEqual({
      error: "Choose a JPEG, PNG, WebP or PDF file.",
    });
    expect(parseReceiptFile({ name: "r.html", contentType: "text/html", sizeBytes: 10 })).toEqual({
      error: "Choose a JPEG, PNG, WebP or PDF file.",
    });
    expect(parseReceiptFile({ name: "r.png", contentType: "image/png", sizeBytes: 0 })).toEqual({
      error: "This file is empty.",
    });
    expect(parseReceiptFile({ name: "r.png", contentType: "image/png", sizeBytes: RECEIPT_MAX_BYTES + 1 })).toEqual({
      error: "Choose a file of at most 5 MB.",
    });
    expect("error" in parseReceiptFile({ name: "r.png", contentType: "image/png", sizeBytes: 1.5 })).toBe(true);
    expect("error" in parseReceiptFile(null)).toBe(true);
  });

  test("cleans the name", () => {
    expect(parseReceiptFile({ name: " \u0007 ", contentType: "image/png", sizeBytes: 10 })).toEqual({
      data: { name: "Receipt", contentType: "image/png", sizeBytes: 10 },
    });
  });
});

describe("receiptParentSchema", () => {
  test("a transaction or a transfer, by UUID", () => {
    const id = "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a";
    expect(receiptParentSchema.safeParse({ kind: "transaction", id }).success).toBe(true);
    expect(receiptParentSchema.safeParse({ kind: "transfer", id }).success).toBe(true);
    expect(receiptParentSchema.safeParse({ kind: "account", id }).success).toBe(false);
    expect(receiptParentSchema.safeParse({ kind: "transaction", id: "1" }).success).toBe(false);
  });

  test("the limit's message names the kind", () => {
    expect(fullMessage("transaction")).toBe("A transaction can have at most 5 receipts.");
    expect(fullMessage("transfer")).toBe("A transfer can have at most 5 receipts.");
  });
});

describe("sniffReceiptType", () => {
  test("names each type from its first bytes", () => {
    expect(sniffReceiptType(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe("image/jpeg");
    expect(sniffReceiptType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("image/png");
    expect(sniffReceiptType(ascii("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("image/webp");
    expect(sniffReceiptType(ascii("%PDF-1.7\n"))).toBe("application/pdf");
  });

  test("refuses HTML, SVG, text, a RIFF that isn't WebP, and a truncated file", () => {
    expect(sniffReceiptType(ascii("<!doctype html><script>"))).toBeNull();
    expect(sniffReceiptType(ascii('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffReceiptType(ascii("just some text"))).toBeNull();
    expect(sniffReceiptType(ascii("RIFF\u0000\u0000\u0000\u0000WAVEfmt "))).toBeNull();
    expect(sniffReceiptType(bytes(0x89, 0x50, 0x4e))).toBeNull();
    expect(sniffReceiptType(ascii("RIFF\u0000\u0000"))).toBeNull();
    expect(sniffReceiptType(bytes())).toBeNull();
  });
});

describe("the browser's own checks", () => {
  test("receiptTypeOf trusts a known type, else the extension when the browser gave none", () => {
    expect(receiptTypeOf({ name: "a.png", type: "image/png" })).toBe("image/png");
    expect(receiptTypeOf({ name: "a.jpg", type: "image/jpg" })).toBe("image/jpeg");
    expect(receiptTypeOf({ name: "a.JPEG", type: "" })).toBe("image/jpeg");
    expect(receiptTypeOf({ name: "a.pdf", type: "application/octet-stream" })).toBe("application/pdf");
    // A reported type that isn't one of the four is refused, whatever the name says.
    expect(receiptTypeOf({ name: "a.png", type: "text/html" })).toBeNull();
    expect(receiptTypeOf({ name: "a.heic", type: "image/heic" })).toBeNull();
    expect(receiptTypeOf({ name: "a.docx", type: "" })).toBeNull();
  });

  test("checkReceiptFile gives each refusal its message", () => {
    const file = (name: string, type: string, size: number) =>
      new File([new Uint8Array(size)], name, { type });
    expect(checkReceiptFile(file("a.txt", "text/plain", 10))).toEqual({ error: "Choose a JPEG, PNG, WebP or PDF file." });
    expect(checkReceiptFile(file("a.png", "image/png", 0))).toEqual({ error: "This file is empty." });
    expect(checkReceiptFile(file("a.png", "image/png", 12))).toEqual({
      data: { name: "a.png", contentType: "image/png", sizeBytes: 12 },
    });
  });
});

test("formatFileSize", () => {
  expect(formatFileSize(1)).toBe("1 byte");
  expect(formatFileSize(820)).toBe("820 bytes");
  expect(formatFileSize(240 * 1024)).toBe("240 KB");
  expect(formatFileSize(1.25 * 1024 * 1024)).toBe("1.3 MB");
  expect(formatFileSize(5 * 1024 * 1024)).toBe("5 MB");
});
