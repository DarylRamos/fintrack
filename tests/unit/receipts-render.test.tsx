import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

// The receipts UI (unit 2.7), rendered without data access: the Receipts card on an entry's page, the
// paperclip on history rows, the Add dialog's file field and the delete wording. The actions are never
// called while rendering. See context/feature-specs/phase-2/2.7-receipt-attachments.md, Pages and UI.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(app)/transactions/actions", () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
}));
vi.mock("@/app/(app)/transactions/transfers/actions", () => ({
  createTransfer: vi.fn(),
  updateTransfer: vi.fn(),
  deleteTransfer: vi.fn(),
}));
vi.mock("@/app/(app)/transactions/attachments/actions", () => ({
  startReceiptUpload: vi.fn(),
  finishReceiptUpload: vi.fn(),
  removeReceipt: vi.fn(),
}));
vi.mock("@/app/(app)/accounts/actions", () => ({
  createAccount: vi.fn(),
  updateAccount: vi.fn(),
  setAccountArchived: vi.fn(),
  deleteAccount: vi.fn(),
}));

import { chooseReceipts, NO_RECEIPTS, ReceiptFilesField } from "@/components/attachments/receipt-files-field";
import { receiptHref, receiptMeta, type ReceiptItem } from "@/components/attachments/receipt-text";
import { ReceiptsCard } from "@/components/attachments/receipts-card";
import { TransactionDetailsView } from "@/components/transactions/transaction-details-view";
import { TransactionListView } from "@/components/transactions/transaction-list-view";
import { deleteTransferText } from "@/components/transfers/transfer-text";

import { listProps, transactionView, transferRows, transferView } from "./transfer-fixtures";

const entry = { kind: "transaction" as const, id: "9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a" };

function receipt(index: number, contentType: ReceiptItem["contentType"] = "image/png"): ReceiptItem {
  return { id: `00000000-0000-4000-8000-00000000000${index}`, name: `receipt-${index}.png`, contentType, sizeBytes: 245_760 };
}

function card(receipts: ReceiptItem[], kind: "transaction" | "transfer" = "transaction"): string {
  return renderToStaticMarkup(<ReceiptsCard parent={{ ...entry, kind }} receipts={receipts} onStatus={() => {}} />);
}

describe("the Receipts card", () => {
  test("empty: the heading, Add receipt and No receipts yet", () => {
    const html = card([]);
    expect(html).toContain(">Receipts</h2>");
    expect(html).toContain("Add receipt");
    expect(html).toContain("No receipts yet.");
    expect(html).toContain('accept="image/jpeg,image/png,image/webp,application/pdf,');
  });

  test("each receipt: its name opens the preview, its size, and a Remove button named after it", () => {
    const html = card([receipt(1), { ...receipt(2, "application/pdf"), name: "invoice.pdf", sizeBytes: 1_300_000 }]);
    expect(html).toContain(">receipt-1.png</button>");
    expect(html).toContain("PNG · 240 KB");
    expect(html).toContain("PDF · 1.2 MB");
    expect(html).toContain('aria-label="Remove invoice.pdf"');
    expect(html).not.toContain("No receipts yet.");
    // The name is a button for the preview, not a link that could be prefetched.
    expect(html).not.toContain("href=");
  });

  test("at 5, Add receipt is off and says why", () => {
    const html = card([1, 2, 3, 4, 5].map((index) => receipt(index)), "transfer");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*Add receipt/);
    expect(html).toContain("A transfer can have at most 5 receipts.");
  });

  test("a transaction's page shows the card; a fee's doesn't", () => {
    const props = {
      categories: [],
      tagSuggestions: [],
      accounts: [],
      preferredCurrency: "SGD" as const,
      converted: { kind: "same" as const },
    };
    const page = renderToStaticMarkup(
      <TransactionDetailsView transaction={transactionView()} receipts={[receipt(1)]} {...props} />,
    );
    expect(page).toContain(">Receipts</h2>");
    const fee = renderToStaticMarkup(
      <TransactionDetailsView
        transaction={transactionView({ transferId: "7d444840-9dc0-41c8-8f38-8a7b1e2f4a10", description: "Transfer fee" })}
        receipts={[]}
        {...props}
      />,
    );
    expect(fee).not.toContain(">Receipts</h2>");
  });
});

describe("the history's paperclip (Question E)", () => {
  test("a transaction with receipts: the icon and its count in the row's name", () => {
    const html = renderToStaticMarkup(
      <TransactionListView
        {...listProps([
          { kind: "transaction", transaction: transactionView({ attachmentCount: 2 }) },
          { kind: "transaction", transaction: transactionView({ id: "1e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a" }) },
        ])}
      />,
    );
    expect(html.match(/lucide-paperclip/g)).toHaveLength(1);
    expect(html).toContain(", 2 receipts\"");
  });

  test("both rows of a transfer with a receipt", () => {
    const html = renderToStaticMarkup(
      <TransactionListView {...listProps(transferRows(transferView({ attachmentCount: 1 })))} />,
    );
    expect(html.match(/lucide-paperclip/g)).toHaveLength(2);
    expect(html.match(/, 1 receipt"/g)).toHaveLength(2);
  });
});

describe("the Add dialog's Receipts field", () => {
  const file = (name: string, type: string, size = 100) => new File([new Uint8Array(size)], name, { type });

  test("renders the helper and the chosen files", () => {
    const html = renderToStaticMarkup(
      <ReceiptFilesField
        idPrefix="transaction"
        value={{ files: [file("a.png", "image/png")], errors: ["b.txt: Choose a JPEG, PNG, WebP or PDF file."] }}
        onChange={() => {}}
      />,
    );
    expect(html).toContain("Receipts (optional)");
    expect(html).toContain("JPEG, PNG, WebP or PDF, up to 5 MB each. Up to 5.");
    expect(html).toContain('aria-label="Remove a.png"');
    expect(html).toContain("b.txt: Choose a JPEG, PNG, WebP or PDF file.");
  });

  test("chooseReceipts keeps usable files, up to 5, and a line for each refusal", () => {
    const picked = [
      file("1.png", "image/png"),
      file("notes.txt", "text/plain"),
      file("empty.pdf", "application/pdf", 0),
      ...[2, 3, 4, 5, 6].map((index) => file(`${index}.jpg`, "image/jpeg")),
    ];
    const chosen = chooseReceipts(NO_RECEIPTS.files, picked);
    expect(chosen.files.map((item) => item.name)).toEqual(["1.png", "2.jpg", "3.jpg", "4.jpg", "5.jpg"]);
    expect(chosen.errors).toEqual([
      "notes.txt: Choose a JPEG, PNG, WebP or PDF file.",
      "empty.pdf: This file is empty.",
      "6.jpg: Choose at most 5 receipts.",
    ]);
  });
});

describe("wording", () => {
  test("a transfer's delete text names its receipts", () => {
    expect(deleteTransferText({ hasFee: true, incomplete: false, hasReceipts: true })).toBe(
      "It's removed for good, with its fee and its receipts, and both accounts' balances change. This can't be undone.",
    );
    expect(deleteTransferText({ hasFee: false, incomplete: false, hasReceipts: true })).toBe(
      "It's removed for good, with its receipts, and both accounts' balances change. This can't be undone.",
    );
  });

  test("receipt addresses and meta", () => {
    expect(receiptHref("abc")).toBe("/transactions/attachments/abc");
    expect(receiptMeta({ contentType: "image/webp", sizeBytes: 820 })).toBe("WebP · 820 bytes");
  });
});
