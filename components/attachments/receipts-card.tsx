"use client";

import { FileText, ImageIcon, LoaderCircle, Paperclip, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { removeReceipt } from "@/app/(app)/transactions/attachments/actions";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { FormAlert } from "@/components/auth/form-alert";
import { settingsDangerButtonClass, settingsOutlineButtonClass } from "@/components/settings/styles";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { fullMessage, RECEIPT_ACCEPT, RECEIPTS_PER_ENTRY, type ReceiptParent } from "@/lib/validation/attachment";

import { ReceiptPreviewDialog } from "./receipt-preview-dialog";
import { receiptMeta, type ReceiptItem } from "./receipt-text";
import { checkReceiptFile, failureLine, uploadReceipt } from "./receipt-upload";

// The Receipts card on an income's, an expense's or a transfer's own page (unit 2.7): the entry's
// receipts, oldest first, each opening the preview; Add receipt (several files at once, one at a time,
// each failure on its own line); and Remove, which asks first. Changes apply at once and are separate
// from the Edit dialog (Question B). Receipts added or removed here show at once, before the page's
// refreshed data arrives. A fee's page has no card. See context/feature-specs/phase-2/2.7-receipt-attachments.md,
// Pages and UI.

export interface ReceiptsCardProps {
  parent: ReceiptParent;
  receipts: readonly ReceiptItem[];
  // The page's status pop-up ("Receipt added.").
  onStatus: (text: string) => void;
}

function ReceiptIcon({ receipt }: { receipt: Pick<ReceiptItem, "contentType"> }) {
  const Icon = receipt.contentType === "application/pdf" ? FileText : ImageIcon;
  return <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />;
}

const iconButtonClass =
  "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors duration-200 hover:bg-fill hover:text-error focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none sm:size-9";

export function ReceiptsCard({ parent, receipts, onStatus }: ReceiptsCardProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const [added, setAdded] = useState<readonly ReceiptItem[]>([]);
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(new Set());
  const [uploading, setUploading] = useState<readonly string[]>([]);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [previewing, setPreviewing] = useState<ReceiptItem | null>(null);
  const [removing, setRemoving] = useState<ReceiptItem | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [removePending, startRemove] = useTransition();
  useCloseOnBack(removing !== null, () => {
    if (!removePending) {
      setRemoving(null);
    }
  });

  // The page's receipts, plus ones added here that its refreshed data hasn't brought yet, minus removed.
  const shown = [...receipts, ...added.filter((item) => !receipts.some((receipt) => receipt.id === item.id))].filter(
    (receipt) => !removedIds.has(receipt.id),
  );
  const busy = uploading.length > 0;
  const full = shown.length >= RECEIPTS_PER_ENTRY;

  async function addFiles(files: File[]) {
    if (files.length === 0) {
      return;
    }
    // A file the browser can already refuse (type, size) gets its line at once and never joins the queue.
    const lines: string[] = [];
    const usable: File[] = [];
    for (const file of files) {
      const checked = checkReceiptFile(file);
      if ("error" in checked) {
        lines.push(failureLine(file.name, checked.error));
      } else {
        usable.push(file);
      }
    }
    const room = Math.max(0, RECEIPTS_PER_ENTRY - shown.length);
    const sending = usable.slice(0, room);
    lines.push(...usable.slice(room).map((file) => failureLine(file.name, fullMessage(parent.kind))));
    setErrors([...lines]);
    if (sending.length === 0) {
      return;
    }
    setUploading(sending.map((file) => file.name));
    let count = 0;
    for (const file of sending) {
      const outcome = await uploadReceipt(parent, file);
      if ("error" in outcome) {
        lines.push(failureLine(file.name, outcome.error));
      } else {
        count += 1;
        setAdded((list) => [...list, outcome.receipt]);
      }
      setUploading((list) => list.slice(1));
    }
    setErrors([...lines]);
    if (count > 0) {
      startTransition(() => {
        onStatus(count === 1 ? "Receipt added." : `${count} receipts added.`);
        router.refresh();
      });
    }
  }

  function onRemove() {
    const receipt = removing;
    if (!receipt) {
      return;
    }
    setRemoveError(null);
    startRemove(async () => {
      const result = await removeReceipt(receipt.id);
      if ("error" in result && result.error.code !== "NOT_FOUND") {
        setRemoveError(result.error.message);
        return;
      }
      setRemovedIds((ids) => new Set(ids).add(receipt.id));
      setRemoving(null);
      startTransition(() => {
        onStatus("Receipt removed.");
        router.refresh();
      });
    });
  }

  const headingId = `receipts-heading-${parent.id}`;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4 md:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 id={headingId} className="text-base font-semibold text-ink">
          Receipts
        </h2>
        <button
          type="button"
          disabled={busy || full}
          aria-disabled={busy || full}
          aria-describedby={full ? `${headingId}-full` : undefined}
          onClick={() => input.current?.click()}
          className={cn(settingsOutlineButtonClass, "w-full sm:w-auto")}
        >
          <Paperclip className="size-4" aria-hidden="true" />
          Add receipt
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept={RECEIPT_ACCEPT}
          hidden
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void addFiles(files);
          }}
        />
      </div>
      {full ? (
        <p id={`${headingId}-full`} className="text-sm text-ink-muted">
          {fullMessage(parent.kind)}
        </p>
      ) : null}
      <FormAlert message={errors.length > 0 ? errors.join("\n") : null} />
      {shown.length === 0 && !busy ? <p className="text-sm text-ink-muted">No receipts yet.</p> : null}
      {shown.length > 0 || busy ? (
        <ul className="flex flex-col divide-y divide-line">
          {shown.map((receipt) => (
            <li key={receipt.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
              <ReceiptIcon receipt={receipt} />
              <div className="flex min-w-0 flex-1 flex-col">
                <button
                  type="button"
                  onClick={() => setPreviewing(receipt)}
                  className="min-w-0 cursor-pointer truncate rounded-sm text-left text-sm font-medium text-ink underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
                >
                  {receipt.name}
                </button>
                <span className="text-xs text-ink-muted">{receiptMeta(receipt)}</span>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${receipt.name}`}
                onClick={() => {
                  setRemoveError(null);
                  setRemoving(receipt);
                }}
                className={iconButtonClass}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
          {uploading.map((name, index) => (
            <li key={`uploading-${index}-${name}`} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
              <LoaderCircle className="size-4 shrink-0 animate-spin text-ink-muted motion-reduce:animate-none" aria-hidden="true" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium text-ink">{name}</span>
                <span className="text-xs text-ink-muted">{index === 0 ? "Uploading…" : "Waiting…"}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {busy ? `Uploading ${uploading[0]}` : ""}
      </p>

      <ReceiptPreviewDialog receipt={previewing} onClose={() => setPreviewing(null)} />

      <Dialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next && !removePending) {
            setRemoving(null);
          }
        }}
      >
        <DialogContent className="rounded-xl sm:max-w-sm">
          <DialogHeader className="pr-8">
            <DialogTitle>Remove this receipt?</DialogTitle>
            <DialogDescription className="break-words">
              {removing?.name} is removed for good. This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <FormAlert message={removeError} />
          <DialogFooter className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={removePending}
              onClick={() => setRemoving(null)}
              className={settingsOutlineButtonClass}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removePending}
              aria-disabled={removePending}
              onClick={onRemove}
              className={settingsDangerButtonClass}
            >
              {removePending ? (
                <>
                  <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  Removing…
                </>
              ) : (
                "Remove"
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
