"use client";

import { ExternalLink, FileText, LoaderCircle } from "lucide-react";
import { useState } from "react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import { receiptHref, receiptMeta, type ReceiptItem } from "./receipt-text";

// A receipt's preview (unit 2.7, Question D): an image shows inside the dialog, as large as fits, with
// Open in new tab for full size; a PDF shows its name and size with Open PDF, which opens a new tab
// (Question H: phone browsers can't show a PDF inside a page, and a viewer would be a new dependency).
// Both load through /transactions/attachments/<id>, which checks ownership and answers with a link that
// lasts 60 seconds, so the image never outlives the session. Back closes it, as every dialog
// (architecture.md → Navigation History). See context/feature-specs/phase-2/2.7-receipt-attachments.md.

type LoadState = "loading" | "loaded" | "failed";

function ImagePreview({ receipt }: { receipt: ReceiptItem }) {
  const [state, setState] = useState<LoadState>("loading");
  // A new value asks the route again: its link from the failed try may have expired.
  const [attempt, setAttempt] = useState(0);
  const src = attempt === 0 ? receiptHref(receipt.id) : `${receiptHref(receipt.id)}?try=${attempt}`;

  return (
    <div className="relative flex min-h-48 items-center justify-center overflow-hidden rounded-lg bg-fill">
      {state === "loading" ? (
        <LoaderCircle
          className="absolute size-6 animate-spin text-ink-muted motion-reduce:animate-none"
          aria-label="Loading the receipt"
        />
      ) : null}
      {state === "failed" ? (
        <div role="alert" className="flex flex-col items-center gap-3 p-6 text-center text-sm text-ink-muted">
          <p>This receipt couldn&apos;t be loaded.</p>
          <button
            type="button"
            onClick={() => {
              setState("loading");
              setAttempt((value) => value + 1);
            }}
            className={settingsOutlineButtonClass}
          >
            Try again
          </button>
        </div>
      ) : (
        // A plain <img>, not next/image: the file is private and short-lived, so it must not pass
        // through the image optimizer, and its size isn't known ahead.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt={receipt.name}
          referrerPolicy="no-referrer"
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
          className={cn("max-h-[70dvh] w-full object-contain", state === "loading" && "invisible")}
        />
      )}
    </div>
  );
}

function PdfPreview({ receipt }: { receipt: ReceiptItem }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg bg-fill px-4 py-8 text-center">
      <FileText className="size-10 text-ink-muted" aria-hidden="true" />
      <p className="max-w-full text-sm font-medium break-words text-ink">{receipt.name}</p>
      <p className="text-xs text-ink-muted">{receiptMeta(receipt)}</p>
      <p className="text-sm text-ink-muted">PDFs open in a new tab.</p>
    </div>
  );
}

export function ReceiptPreviewDialog({ receipt, onClose }: { receipt: ReceiptItem | null; onClose: () => void }) {
  const open = receipt !== null;
  useCloseOnBack(open, onClose);
  // Keeps the last receipt while the dialog animates closed.
  const [shown, setShown] = useState<ReceiptItem | null>(receipt);
  if (receipt && receipt !== shown) {
    setShown(receipt);
  }
  const current = receipt ?? shown;
  const isPdf = current?.contentType === "application/pdf";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-4 sm:max-w-3xl md:p-6">
        <DialogHeader className="min-w-0 pr-8">
          <DialogTitle className="truncate">{current?.name ?? "Receipt"}</DialogTitle>
          <DialogDescription className="sr-only">
            {isPdf ? "This receipt is a PDF, which opens in a new tab." : "A preview of this receipt."}
          </DialogDescription>
        </DialogHeader>
        {current ? (
          isPdf ? (
            <PdfPreview receipt={current} />
          ) : (
            <ImagePreview key={current.id} receipt={current} />
          )
        ) : null}
        {current ? (
          <DialogFooter className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <a
              href={receiptHref(current.id)}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(isPdf ? settingsPrimaryButtonClass : settingsOutlineButtonClass, "w-full sm:w-auto")}
            >
              <ExternalLink className="size-4" aria-hidden="true" />
              {isPdf ? "Open PDF" : "Open in new tab"}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
