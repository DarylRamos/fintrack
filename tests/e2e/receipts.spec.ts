import { randomUUID } from "node:crypto";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { addAccount, deleteAccounts, SAVE_TIMEOUT } from "./accounts-helpers";
import { hasTestAccount, NO_TEST_ACCOUNT, SIGNED_IN_STATE } from "./auth-state";
import { PDF_BYTES, PNG_BYTES, receiptsBucketFor } from "./storage-session";
import { openAddTransaction } from "./transactions-helpers";

// Receipts on transactions and transfers (unit 2.7). See context/feature-specs/phase-2/2.7-receipt-attachments.md,
// step 6. The signed-out test runs everywhere; CI can't reach Storage, so the rest are local only, with the
// development test account. Saving runs at desktop width only (the desktop and phone runs share the
// account). Every account this file adds is named "E2R <id> …" (its own prefix) and deleted afterwards
// with its history, even if a step fails; that also removes the receipts' files, which the test checks.
// Files are generated here (a 1×1 PNG, a tiny PDF, text); their names are made up.

const NBSP = " ";
const UPLOAD_TIMEOUT = 30_000;

function heading(page: Page) {
  return page.getByRole("heading", { level: 1 });
}

function row(page: Page, start: string) {
  return page.getByRole("link", { name: new RegExp(`^${start.replaceAll(NBSP, " ")}`) });
}

function receiptsCard(page: Page) {
  return page.getByRole("region", { name: "Receipts" });
}

async function noHorizontalScroll(page: Page) {
  const scrolls = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(scrolls).toBe(false);
}

type Upload = { name: string; mimeType: string; buffer: Buffer };

// Clicks a button that opens the file picker and chooses these files.
async function chooseFiles(page: Page, button: Locator, files: Upload[]) {
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles(files);
}

async function chooseTab(dialog: Locator, name: "Expense" | "Income" | "Transfer") {
  await dialog.getByRole("group", { name: "Type" }).getByText(name, { exact: true }).click();
  await expect(dialog.getByRole("radio", { name })).toBeChecked();
}

test.describe("signed out", () => {
  test("a receipt's link goes to sign-in", async ({ page }) => {
    await page.goto(`/transactions/attachments/${randomUUID()}`);
    await expect(page).toHaveURL(/\/sign-in(\?|$)/);
  });
});

test.describe("signed in", () => {
  test.skip(!hasTestAccount, NO_TEST_ACCOUNT);
  test.use({ storageState: SIGNED_IN_STATE });

  test("an unknown or malformed receipt is a plain 404", async ({ page }) => {
    for (const id of [randomUUID(), "not-a-uuid"]) {
      const response = await page.goto(`/transactions/attachments/${id}`);
      expect(response?.status()).toBe(404);
      expect(response?.headers()["cache-control"]).toBe("no-store");
    }
  });

  test("Storage refuses another user's folder with this session", async ({ page }) => {
    // A visit first, so the session cookie is fresh.
    await page.goto("/dashboard");
    const { bucket, userId } = await receiptsBucketFor(page.context());
    // The session itself works: its own folder can be listed.
    expect((await bucket.list(userId)).error).toBeNull();

    const other = randomUUID();
    const path = `${other}/${randomUUID()}.png`;
    expect((await bucket.createSignedUploadUrl(path)).error).not.toBeNull();
    expect((await bucket.upload(path, PNG_BYTES, { contentType: "image/png" })).error).not.toBeNull();
    const listed = await bucket.list(other);
    expect(listed.error !== null || listed.data.length === 0).toBe(true);
    expect((await bucket.createSignedUrl(path, 60)).error).not.toBeNull();
    const removed = await bucket.remove([path]);
    expect(removed.error !== null || removed.data.length === 0).toBe(true);
  });

  test("adds, previews and removes receipts on an expense and a transfer; refusals leave nothing", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Saves at desktop width only; the runs share one account");
    test.setTimeout(300_000);
    await deleteAccounts(page, "E2R [0-9a-f]{8} ");
    const prefix = `E2R ${randomUUID().slice(0, 8)}`;
    const cash = `${prefix} Cash`;
    const bank = `${prefix} Bank`;
    const expense = `${prefix} Lunch`;
    const png: Upload = { name: `${prefix} lunch.png`, mimeType: "image/png", buffer: PNG_BYTES };
    const pdf: Upload = { name: `${prefix} invoice.pdf`, mimeType: "application/pdf", buffer: PDF_BYTES };
    const started = Date.now();

    try {
      await addAccount(page, { name: cash, currency: "SGD", openingBalance: "100" });
      await addAccount(page, { name: bank, currency: "SGD" });

      // 1. An expense with a PNG, from the Add dialog.
      const add = await openAddTransaction(page);
      await add.getByLabel("Account", { exact: true }).selectOption({ label: `${cash} · SGD` });
      await add.getByLabel("Amount", { exact: true }).filter({ visible: true }).fill("12.30");
      await add.getByLabel("Description").fill(expense);
      const field = add.getByRole("group", { name: "Receipts (optional)" }).filter({ visible: true });
      await chooseFiles(page, field.getByRole("button", { name: "Choose files" }), [png]);
      await expect(field.getByText(png.name)).toBeVisible();
      await add.getByRole("button", { name: "Add transaction" }).click();
      await expect(add).toBeHidden({ timeout: UPLOAD_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Transaction added.");
      const expenseRow = row(page, `${expense}, expense, `);
      await expect(expenseRow).toHaveAccessibleName(/, 1 receipt$/);
      await expect(expenseRow.locator(".lucide-paperclip")).toHaveCount(1);

      // The page lists it; the preview loads the image through the open route's 303.
      await expenseRow.click();
      await expect(heading(page)).toHaveText(expense);
      const card = receiptsCard(page);
      await expect(card.getByRole("button", { name: png.name, exact: true })).toBeVisible();
      await expect(card).toContainText("PNG · 70 bytes");
      await card.getByRole("button", { name: png.name, exact: true }).click();
      const preview = page.getByRole("dialog");
      await expect(preview.getByRole("heading", { name: png.name })).toBeVisible();
      const image = preview.getByRole("img", { name: png.name });
      await expect(image).toBeVisible({ timeout: UPLOAD_TIMEOUT });
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(1);
      await expect(preview.getByRole("link", { name: /Open in new tab/ })).toBeVisible();

      // Phone width: nothing scrolls sideways, the preview included. Back closes the preview only.
      const pageUrl = page.url();
      await page.setViewportSize({ width: 375, height: 812 });
      await noHorizontalScroll(page);
      await page.goBack();
      await expect(preview).toBeHidden();
      await expect(page).toHaveURL(pageUrl);
      await noHorizontalScroll(page);
      await page.setViewportSize({ width: 1440, height: 900 });

      // 2. On the page: add a PDF, then remove it.
      await chooseFiles(page, card.getByRole("button", { name: "Add receipt" }), [pdf]);
      await expect(page.getByRole("status")).toHaveText("Receipt added.", { timeout: UPLOAD_TIMEOUT });
      await expect(card.getByRole("button", { name: pdf.name, exact: true })).toBeVisible();
      await card.getByRole("button", { name: `Remove ${pdf.name}` }).click();
      const confirm = page.getByRole("dialog");
      await expect(confirm.getByRole("heading", { name: "Remove this receipt?" })).toBeVisible();
      await confirm.getByRole("button", { name: "Remove", exact: true }).click();
      await expect(confirm).toBeHidden({ timeout: SAVE_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Receipt removed.");
      await expect(card.getByRole("button", { name: pdf.name, exact: true })).toHaveCount(0);

      // 3. Refusals: a text file, a file over 5 MB, and text renamed .png. Each gets its line; none stays.
      await chooseFiles(page, card.getByRole("button", { name: "Add receipt" }), [
        { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a receipt") },
        { name: "huge.png", mimeType: "image/png", buffer: Buffer.concat([PNG_BYTES, Buffer.alloc(5 * 1024 * 1024)]) },
        { name: "fake.png", mimeType: "image/png", buffer: Buffer.from("<!doctype html><p>not an image</p>") },
      ]);
      const alert = card.getByRole("alert");
      await expect(alert).toContainText("fake.png: This file isn't a JPEG, PNG, WebP or PDF.", { timeout: UPLOAD_TIMEOUT });
      await expect(alert).toContainText("notes.txt: Choose a JPEG, PNG, WebP or PDF file.");
      await expect(alert).toContainText("huge.png: Choose a file of at most 5 MB.");
      await expect(card.getByRole("listitem")).toHaveCount(1);
      await page.reload();
      await expect(receiptsCard(page).getByRole("listitem")).toHaveCount(1);

      // 4. A transfer with a PDF: both rows show it, the fee doesn't; its preview has Open PDF.
      const second = await openAddTransaction(page);
      await chooseTab(second, "Transfer");
      await page.locator("#transfer-from").selectOption({ label: `${cash} · SGD` });
      await page.locator("#transfer-to").selectOption({ label: `${bank} · SGD` });
      await page.locator("#transfer-amount").fill("10");
      await page.locator("#transfer-fee").fill("1");
      const transferField = second.getByRole("group", { name: "Receipts (optional)" }).filter({ visible: true });
      await chooseFiles(page, transferField.getByRole("button", { name: "Choose files" }), [pdf]);
      await second.getByRole("button", { name: "Add transfer" }).click();
      await expect(second).toBeHidden({ timeout: UPLOAD_TIMEOUT });
      await expect(page.getByRole("status")).toHaveText("Transfer added.");
      const sent = row(page, `Sent to ${bank}, transfer, ${cash}, `);
      await expect(sent).toHaveAccessibleName(/, 1 receipt$/);
      await expect(row(page, `Received from ${cash}, transfer, ${bank}, `)).toHaveAccessibleName(/, 1 receipt$/);
      await expect(row(page, `Transfer fee, expense, ${cash}, `)).not.toHaveAccessibleName(/receipt/);

      await sent.click();
      await expect(heading(page)).toHaveText("Transfer");
      const transferCard = receiptsCard(page);
      await transferCard.getByRole("button", { name: pdf.name, exact: true }).click();
      const pdfPreview = page.getByRole("dialog");
      await expect(pdfPreview).toContainText("PDFs open in a new tab.");
      // Open PDF opens the route in a new tab. Headless Chromium downloads a PDF rather than showing it,
      // so the route is followed by hand: a 303 to a short-lived signed link (never printed) that serves
      // the PDF.
      const openPdf = pdfPreview.getByRole("link", { name: /Open PDF/ });
      await expect(openPdf).toHaveAttribute("target", "_blank");
      const href = (await openPdf.getAttribute("href")) ?? "";
      expect(href).toMatch(/^\/transactions\/attachments\/[0-9a-f-]{36}$/);
      const opened = await page.request.get(href, { maxRedirects: 0 });
      expect(opened.status()).toBe(303);
      const signed = new URL(opened.headers()["location"] ?? "");
      expect(signed.pathname.startsWith("/storage/v1/object/sign/receipts/")).toBe(true);
      const file = await page.request.get(signed.toString());
      expect(file.status()).toBe(200);
      expect(file.headers()["content-type"]).toBe("application/pdf");
      await page.keyboard.press("Escape");
      await expect(pdfPreview).toBeHidden();

      // The fee's page has no Receipts card.
      await page.getByRole("link", { name: `SGD${NBSP}1.00` }).click();
      await expect(heading(page)).toHaveText("Transfer fee");
      await expect(receiptsCard(page)).toHaveCount(0);
    } finally {
      await deleteAccounts(page, prefix);
      // Deleting the accounts with their history removes the receipts' files too (after the response).
      const { bucket, userId } = await receiptsBucketFor(page.context());
      await expect
        .poll(
          async () => {
            const listed = await bucket.list(userId, { limit: 1000 });
            if (listed.error) {
              return -1;
            }
            return listed.data.filter((item) => Date.parse(item.created_at ?? "") >= started - 60_000).length;
          },
          { timeout: SAVE_TIMEOUT, message: "This run's receipt files should be gone" },
        )
        .toBe(0);
    }
  });
});
