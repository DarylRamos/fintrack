"use client";

import { LoaderCircle, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";

import { deleteTransaction } from "@/app/(app)/transactions/actions";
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

// Deleting a transaction (unit 2.2), from its own page since the owner's UI change of 2026-11-29: a
// destructive outline Delete button that asks first. Delete is permanent; on success the action
// redirects to the list, which says "Transaction deleted.". Errors show in the dialog. Unit 2.7: with
// receipts, the text says they go too.
export function DeleteTransaction({ id, hasReceipts = false }: { id: string; hasReceipts?: boolean }) {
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
      const result = await deleteTransaction(id);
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
            <DialogTitle>Delete this transaction?</DialogTitle>
            <DialogDescription>
              {hasReceipts
                ? "It's removed for good, with its receipts. This can't be undone."
                : "It's removed for good. This can't be undone."}
            </DialogDescription>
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
