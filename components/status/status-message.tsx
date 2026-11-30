"use client";

import { Check, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";

// The status message after a change (units 2.2 and 2.4; the owner's UI changes of 2026-11-29 and
// 2026-11-30): a small pop-up in the lower right. A message shows for a few seconds and then goes, and it never outlives the visit: Cache Components keep a left
// page mounted (hidden in React's <Activity>), with its state, so without this a message from long ago
// was still there on coming back. Hiding a page runs its effects' clean-ups, which clear the message.
// The live region is always rendered, so screen readers announce a message when it appears.

export const STATUS_HIDE_MS = 6_000;

interface Shown {
  text: string;
  // Showing the same text again restarts the timer.
  serial: number;
}

let serial = 0;

export function useStatusMessage() {
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    if (!shown) {
      return;
    }
    const timer = setTimeout(() => setShown(null), STATUS_HIDE_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  // Leaving the page (hidden, not unmounted) clears it. In development React also runs this between its
  // two mounts, before the `done` effect below runs again and shows the message once more.
  useEffect(() => () => setShown(null), []);

  return {
    message: shown?.text ?? null,
    // Changes with every message, so a new one plays its entrance again.
    messageKey: shown?.serial ?? 0,
    show: (text: string | null) => {
      serial += 1;
      setShown(text ? { text, serial } : null);
    },
  };
}

// Shows the message for `?done=<key>` once, then removes the parameter so a reload doesn't show it again.
// The parameter goes through the History API with no state of its own, which Next.js's router picks up
// (its pushState and replaceState integration), so neither the address bar nor the router keeps it. An
// unknown value shows nothing. The value is read from the render, so React's second development mount
// still sees it.
export function useDoneParam(messages: Readonly<Record<string, string>>, show: (text: string) => void) {
  const done = useSearchParams().get("done");
  const text = done !== null && Object.hasOwn(messages, done) ? messages[done] : null;

  useEffect(() => {
    if (done === null) {
      return;
    }
    if (text) {
      show(text);
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("done");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    // `show` is a new function on every render; the effect only follows the parameter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, text]);
}

// The pop-up (owner's UI change of 2026-11-30): fixed in the lower right from `sm` up, across the bottom
// on phones (clear of the home indicator), above the page and below nothing else that is open at the
// same time. The `role="status"` paragraph is always rendered and visible (empty between messages), so
// screen readers announce a message when it appears; the box, its check and the Dismiss button only show
// with a message. It slides and fades in (none with reduced motion) and goes after STATUS_HIDE_MS, or
// at once on Dismiss. Pages kept hidden by Cache Components hide their pop-up with them.
export function StatusToast({
  message,
  messageKey = 0,
  onDismiss,
}: {
  message: string | null;
  messageKey?: number;
  onDismiss: () => void;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-end sm:inset-x-auto sm:right-6 sm:bottom-6">
      <div
        key={messageKey}
        className={cn(
          message &&
            "pointer-events-auto flex w-full items-center gap-2 rounded-xl border border-line bg-surface py-1.5 pr-1.5 pl-4 shadow-sm duration-200 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none sm:w-auto sm:max-w-sm dark:shadow-none",
        )}
      >
        {message ? <Check className="size-4 shrink-0 text-success" aria-hidden="true" /> : null}
        <p role="status" aria-live="polite" className={cn("min-w-0 flex-1 text-sm text-ink", message && "py-1.5")}>
          {message}
        </p>
        {message ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors duration-200 hover:bg-fill hover:text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none motion-reduce:transition-none sm:size-8"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
