"use client";

import { FileText, ImageIcon, Paperclip, X } from "lucide-react";
import { useRef } from "react";

import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { cn } from "@/lib/utils";
import { formatFileSize, RECEIPT_ACCEPT, RECEIPTS_PER_ENTRY } from "@/lib/validation/attachment";

import { checkReceiptFile, failureLine, receiptTypeOf } from "./receipt-upload";

// Receipts (optional) in the Add dialog (unit 2.7, Question B): files are only chosen here; the dialog
// uploads them after the entry is saved. The chosen list belongs to the dialog, so both tabs' forms
// show the same files and they go with whichever entry is added. A file that can't be used gets its own
// line and isn't added. See context/feature-specs/phase-2/2.7-receipt-attachments.md, Pages and UI.

export interface ChosenReceipts {
  files: readonly File[];
  // Lines for files that weren't added ("name: message").
  errors: readonly string[];
}

export const NO_RECEIPTS: ChosenReceipts = { files: [], errors: [] };

// Adds what can be used, up to 5 in all, and a line for each file that can't.
export function chooseReceipts(current: readonly File[], picked: readonly File[]): ChosenReceipts {
  const files = [...current];
  const errors: string[] = [];
  for (const file of picked) {
    const checked = checkReceiptFile(file);
    if ("error" in checked) {
      errors.push(failureLine(file.name, checked.error));
    } else if (files.length >= RECEIPTS_PER_ENTRY) {
      errors.push(failureLine(file.name, `Choose at most ${RECEIPTS_PER_ENTRY} receipts.`));
    } else {
      files.push(file);
    }
  }
  return { files, errors };
}

export function ReceiptFilesField({
  idPrefix,
  value,
  onChange,
  disabled = false,
}: {
  idPrefix: string;
  value: ChosenReceipts;
  onChange: (next: ChosenReceipts) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const labelId = `${idPrefix}-receipts-label`;
  const helpId = `${idPrefix}-receipts-help`;
  const full = value.files.length >= RECEIPTS_PER_ENTRY;

  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="text-sm font-medium text-ink">
        Receipts (optional)
      </span>
      <button
        type="button"
        disabled={disabled || full}
        aria-describedby={helpId}
        onClick={() => input.current?.click()}
        className={cn(settingsOutlineButtonClass, "w-full sm:w-fit")}
      >
        <Paperclip className="size-4" aria-hidden="true" />
        Choose files
      </button>
      <input
        ref={input}
        id={`${idPrefix}-receipts`}
        type="file"
        multiple
        accept={RECEIPT_ACCEPT}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          onChange(chooseReceipts(value.files, picked));
        }}
      />
      <p id={helpId} className="text-xs text-ink-muted">
        JPEG, PNG, WebP or PDF, up to 5 MB each. Up to {RECEIPTS_PER_ENTRY}.
      </p>
      {value.errors.length > 0 ? (
        <ul className="flex flex-col gap-1 text-xs text-error" role="alert">
          {value.errors.map((line, index) => (
            <li key={`${index}-${line}`} className="break-words">
              {line}
            </li>
          ))}
        </ul>
      ) : null}
      {value.files.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
          {value.files.map((file, index) => {
            const Icon = receiptTypeOf(file) === "application/pdf" ? FileText : ImageIcon;
            return (
              <li key={`${index}-${file.name}-${file.size}`} className="flex items-center gap-3 py-1 pr-1 pl-3">
                <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-ink">{file.name}</span>
                  <span className="text-xs text-ink-muted">{formatFileSize(file.size)}</span>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Remove ${file.name}`}
                  onClick={() => onChange({ files: value.files.filter((_, at) => at !== index), errors: [] })}
                  className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors duration-200 hover:bg-fill hover:text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none sm:size-9"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
