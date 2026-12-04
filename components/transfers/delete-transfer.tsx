"use client";

import { LoaderCircle, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";

import { deleteTransfer } from "@/app/(app)/transactions/transfers/actions";
import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { FormAlert } from "@/components/auth/form-alert";
import { settingsDangerButtonClass, settingsOutlineButtonClass } from "@/components/settings/styles";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import { deleteTransferText } from "./transfer-text";

// Deleting a transfer from its page (unit 2.5): a destructive outline Delete button that asks first. On
// success the action redirects to the list, which says "Transfer deleted.". Errors show in the dialog.
export function DeleteTransfer({
  id,
  hasFee,
  incomplete,
  hasReceipts = false,
}: {
  id: string;
  hasFee: boolean;
  incomplete: boolean;
  hasReceipts?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // The phone's back gesture closes the dialog too, except while the delete is under way.
  useCloseOnBack(open, () => {
    if (!pending) {
      setOpen(false);
    }
  });

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteTransfer(id);
      if (result?.error) {
        setError(result.error.message);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className={cn(settingsDangerButtonClass, "w-full sm:w-auto")}
      >
        <Trash2 className="size-4" aria-hidden="true" />
        Delete
      </button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) {
            setOpen(next);
          }
        }}
      >
        <DialogContent className="rounded-xl sm:max-w-sm">
          <DialogHeader className="pr-8">
            <DialogTitle>Delete this transfer?</DialogTitle>
            <DialogDescription>{deleteTransferText({ hasFee, incomplete, hasReceipts })}</DialogDescription>
          </DialogHeader>
          <FormAlert message={error} />
          <DialogFooter className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" disabled={pending} onClick={() => setOpen(false)} className={settingsOutlineButtonClass}>
              Cancel
            </button>
            <button
              type="button"
              disabled={pending}
              aria-disabled={pending}
              onClick={onDelete}
              className={settingsDangerButtonClass}
            >
              {pending ? (
                <>
                  <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  Deleting…
                </>
              ) : (
                "Delete"
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
