import { finishReceiptUpload, type ReceiptView, removeReceipt, startReceiptUpload } from "@/app/(app)/transactions/attachments/actions";
import {
  isReceiptType,
  parseReceiptFile,
  type ReceiptFile,
  type ReceiptParent,
  type ReceiptType,
  RECEIPT_TYPE_MESSAGE,
} from "@/lib/validation/attachment";

// Sends one receipt from the browser (unit 2.7), in three steps: the start action checks the details and
// returns a signed upload URL; the file goes straight to Storage with a plain PUT (Vercel refuses
// bodies over 4.5 MB, so it never passes through the app); the finish action checks the stored file. A
// failed PUT removes the pending row; the server's 3-hour rule cleans up if that call is lost too. No
// Supabase client in the browser bundle. Never logs anything about the file. See
// context/feature-specs/phase-2/2.7-receipt-attachments.md, Why Uploads Don't Go Through a Server Action.

const UPLOAD_FAILED = "Couldn't upload this file. Try again.";

const BY_EXTENSION: Readonly<Record<string, ReceiptType>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

// The file's type as one of the four: what the browser reports, or, when it reports nothing usable,
// what the extension says. The server checks the bytes either way.
export function receiptTypeOf(file: { name: string; type: string }): ReceiptType | null {
  const reported = file.type.toLowerCase();
  if (isReceiptType(reported)) {
    return reported;
  }
  if (reported === "image/jpg" || reported === "image/pjpeg") {
    return "image/jpeg";
  }
  if (reported !== "" && reported !== "application/octet-stream") {
    return null;
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return Object.hasOwn(BY_EXTENSION, extension) ? BY_EXTENSION[extension] : null;
}

// The browser's own check, so a wrong file gets its message before anything is sent.
export function checkReceiptFile(file: File): { data: ReceiptFile } | { error: string } {
  const contentType = receiptTypeOf(file);
  if (!contentType) {
    return { error: RECEIPT_TYPE_MESSAGE };
  }
  return parseReceiptFile({ name: file.name, contentType, sizeBytes: file.size });
}

export type UploadOutcome = { receipt: ReceiptView } | { error: string };

export async function uploadReceipt(parent: ReceiptParent, file: File): Promise<UploadOutcome> {
  const checked = checkReceiptFile(file);
  if ("error" in checked) {
    return checked;
  }
  let started: Awaited<ReturnType<typeof startReceiptUpload>>;
  try {
    started = await startReceiptUpload(parent, checked.data);
  } catch {
    return { error: UPLOAD_FAILED };
  }
  if ("error" in started) {
    return { error: started.error.message };
  }

  const { id, uploadUrl } = started.data;
  let sent = false;
  try {
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "content-type": checked.data.contentType, "x-upsert": "false" },
      body: file,
      // The signed URL is the only credential; no cookies go to Storage.
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    sent = response.ok;
  } catch {
    sent = false;
  }
  if (!sent) {
    await removeReceipt(id).catch(() => undefined);
    return { error: UPLOAD_FAILED };
  }

  try {
    const finished = await finishReceiptUpload(id);
    return "error" in finished ? { error: finished.error.message } : { receipt: finished.data.receipt };
  } catch {
    return { error: UPLOAD_FAILED };
  }
}

// A failed file's line in the card's or the dialog's error list: "<name>: <message>".
export function failureLine(name: string, message: string): string {
  return `${name}: ${message}`;
}
