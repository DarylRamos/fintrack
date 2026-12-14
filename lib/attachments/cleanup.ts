import "server-only";

import { logActionError } from "@/lib/actions/result";
import { forgetAttachments, listRemovable } from "@/lib/db/attachments";
import { receiptPath, removeFiles } from "@/lib/storage/receipts";

// Removes the files of the user's detached and abandoned receipts, then forgets their rows (unit 2.7).
// A row is only ever deleted after its file, so a file is never lost track of; a file that is already
// gone counts as removed. It never throws: a failure is logged and the rows wait for the next run, which
// comes after the next removal, delete or upload. There is no scheduled job, because a job has no user
// session and the app has no secret key (code-standards.md). See
// context/feature-specs/phase-2/2.7-receipt-attachments.md, Data Layer.
export async function removeLeftoverFiles(userId: string): Promise<void> {
  try {
    const removable = await listRemovable(userId);
    if (removable.length === 0) {
      return;
    }
    const removed = await removeFiles(removable.map((receipt) => receiptPath(userId, receipt)));
    if (removed) {
      await forgetAttachments(
        userId,
        removable.map((receipt) => receipt.id),
      );
    }
  } catch (error) {
    logActionError("attachments", "removeLeftoverFiles", error);
  }
}
