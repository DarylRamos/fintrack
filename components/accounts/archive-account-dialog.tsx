"use client";

import { LoaderCircle } from "lucide-react";

import { useCloseOnBack } from "@/components/app-shell/navigation-history";
import { recurringCountText } from "@/components/recurring/recurring-text";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Archiving an account that has active recurring transactions (unit 4.1b, Question H): a notice first,
// because archiving pauses them. Without active ones, Archive works at once and this never opens. The
// server pauses whatever is active when it archives, so a rule added in another tab is paused too.
// Restoring the account resumes nothing. The phone's back gesture closes it, except while archiving. See
// context/feature-specs/phase-4/4.1b-repeat-option-account-rules.md, Accounts with rules.

// "It has 2 active recurring transactions. Archiving pauses them; nothing more is added to this account."
export function archiveNotice(activeRules: number): string {
  const rules = activeRules === 1 ? "1 active recurring transaction" : `${activeRules} active recurring transactions`;
  return `It has ${rules}. Archiving pauses ${activeRules === 1 ? "it" : "them"}; nothing more is added to this account.`;
}

// The status after archiving: "Account archived. 2 recurring transactions paused."
export function archivedMessage(pausedRules: number): string {
  return pausedRules === 0 ? "Account archived." : `Account archived. ${recurringCountText(pausedRules)} paused.`;
}

export function ArchiveAccountDialog({
  name,
  activeRules,
  open,
  pending,
  onOpenChange,
  onArchive,
}: {
  name: string;
  activeRules: number;
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onArchive: () => void;
}) {
  useCloseOnBack(open, () => {
    if (!pending) {
      onOpenChange(false);
    }
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) {
          onOpenChange(next);
        }
      }}
    >
      <DialogContent className="rounded-xl sm:max-w-sm">
        <DialogHeader className="pr-8">
          <DialogTitle className="break-words">Archive {name}?</DialogTitle>
          <DialogDescription>{archiveNotice(activeRules)}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={pending}
            onClick={() => onOpenChange(false)}
            className={settingsOutlineButtonClass}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            aria-disabled={pending}
            onClick={onArchive}
            className={settingsPrimaryButtonClass}
          >
            {pending ? (
              <>
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                Archiving…
              </>
            ) : (
              "Archive"
            )}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
