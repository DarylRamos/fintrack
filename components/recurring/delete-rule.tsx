"use client";

import { LoaderCircle, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";

import { deleteRecurringRule } from "@/app/(app)/transactions/recurring/actions";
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

// Deleting a recurring rule (unit 4.1a): a destructive outline Delete button that asks first. Delete is
// permanent; entries it already added stay. On success the action redirects to the Recurring page, which
// says "Recurring transaction deleted.". Errors show in the dialog.
export function DeleteRule({ id, disabled = false }: { id: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useCloseOnBack(open, () => {
    if (!pending) {
      setOpen(false);
    }
  });

  function onDelete() {
    setError(null);
    startTransition(async () => {
      const result = await deleteRecurringRule(id);
      if (result?.error) {
        setError(result.error.message);
      }
    });
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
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
            <DialogTitle>Delete this recurring transaction?</DialogTitle>
            <DialogDescription>
              No more entries will be added. Entries already added stay as they are. This can&apos;t be undone.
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
