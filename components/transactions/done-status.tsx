"use client";

import { StatusToast, useDoneParam, useStatusMessage } from "@/components/status/status-message";

// The Transactions list's status message, a pop-up in the lower right (unit 2.2, Question F; owner's UI
// change of 2026-11-30). Adding a transaction redirects to
// `/transactions?done=added`, deleting one to `?done=deleted`; the message shows once, for a few
// seconds, and never comes back on a reload or a later visit (components/status/status-message.tsx).

export const DONE_MESSAGES: Readonly<Record<string, string>> = {
  added: "Transaction added.",
  deleted: "Transaction deleted.",
};

export function DoneStatus() {
  const { message, messageKey, show } = useStatusMessage();
  useDoneParam(DONE_MESSAGES, show);
  return <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />;
}
