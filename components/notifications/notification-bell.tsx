"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { markAllNotificationsRead, markNotificationRead } from "@/app/(app)/notifications/actions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { NotificationView } from "@/lib/validation/notification";

import { fetchLatest } from "./fetch-latest";
import { NotificationPanel, PANEL_TITLE_ID, type PanelState } from "./notification-panel";
import { announcementText, badgeText } from "./notification-text";
import { createUnreadCheck } from "./unread-check";

// The header's bell (unit 6.2). From `md` it opens a panel with the newest notifications and View all (the owner's
// UI change of 2026-12-27); on phones it is a link to Notifications. `BellLink` alone is the static shell's version,
// a link at every width, usable before the count arrives. The layout doesn't re-render on navigation, so the count
// comes again with every refresh (each save), and from a check on returning to the tab. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, The header and UI Change.

// The avatar's size, shape and effects (user-menu.tsx): a 44px target, its circle 36px on phones.
const bellClass =
  "group flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page focus-visible:outline-none";

function BellFace({ count }: { count: number | null }) {
  const unread = count !== null && count > 0 ? count : null;
  return (
    <>
      <span
        aria-hidden="true"
        className="relative flex size-9 items-center justify-center rounded-full bg-fill text-ink transition-opacity duration-200 group-hover:opacity-80 motion-reduce:transition-none md:size-11"
      >
        <Bell className="size-5" />
        {unread === null ? null : (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-action px-1 text-xs font-medium whitespace-nowrap text-on-action tabular-nums ring-2 ring-page">
            {badgeText(unread)}
          </span>
        )}
      </span>
      <span className="sr-only">{unread === null ? "Notifications" : `Notifications, ${unread} unread`}</span>
    </>
  );
}

export function BellLink({ count, className }: { count: number | null; className?: string }) {
  return (
    <Link href="/notifications" className={cn(bellClass, className)}>
      <BellFace count={count} />
    </Link>
  );
}

// The desktop bell and its panel. It reads the newest ones each time it opens, keeping the last ones on show
// meanwhile. Not a dialog over the page, so it takes no history entry: a page change closes it.
function BellPanel({ count }: { count: number | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedOn, setOpenedOn] = useState(pathname);
  const [state, setState] = useState<PanelState>({ kind: "loading" });
  const [markAllFailed, setMarkAllFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const content = useRef<HTMLDivElement>(null);
  // Only the latest read may answer.
  const reading = useRef(0);

  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
  }

  async function read() {
    const serial = (reading.current += 1);
    const latest = await fetchLatest();
    if (serial === reading.current) {
      setState(latest ? { kind: "ready", latest } : { kind: "failed" });
    }
  }

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      setMarkAllFailed(false);
      setState((current) => (current.kind === "ready" ? current : { kind: "loading" }));
      void read();
    }
  }

  // Opening one marks it as read while the browser goes to its page. A failure only leaves it unread.
  function openItem(item: NotificationView) {
    setOpen(false);
    if (item.read) {
      return;
    }
    startTransition(async () => {
      try {
        await markNotificationRead(item.id);
      } catch {}
    });
  }

  function markAll() {
    const newestAt = state.kind === "ready" ? state.latest.newestAt : null;
    if (newestAt === null) {
      return;
    }
    setMarkAllFailed(false);
    startTransition(async () => {
      let ok = false;
      try {
        ok = "data" in (await markAllNotificationsRead(newestAt));
      } catch {}
      if (ok) {
        // The button goes with the last unread one, so the panel takes the focus.
        content.current?.focus();
        await read();
      } else {
        startTransition(() => setMarkAllFailed(true));
      }
    });
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger className={cn(bellClass, "hidden md:flex")}>
        <BellFace count={count} />
      </PopoverTrigger>
      <PopoverContent
        ref={content}
        align="end"
        sideOffset={8}
        collisionPadding={16}
        tabIndex={-1}
        aria-labelledby={PANEL_TITLE_ID}
        onOpenAutoFocus={(event) => {
          // The panel itself, not Mark all as read, which a stray Enter would press.
          event.preventDefault();
          content.current?.focus();
        }}
        className="max-h-(--radix-popover-content-available-height) w-95 gap-0 overflow-hidden p-0 max-md:hidden"
      >
        <NotificationPanel
          state={state}
          busy={pending}
          markAllFailed={markAllFailed}
          onOpen={openItem}
          onMarkAll={markAll}
          onRetry={() => {
            setState({ kind: "loading" });
            void read();
          }}
          onViewAll={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

// `count` is null when it couldn't be read. `readAt` changes with every server render, so a new count is told from
// the same one passed again.
export function NotificationBell({ count, readAt }: { count: number | null; readAt: number }) {
  const [shown, setShown] = useState({ count, readAt, announcement: "" });
  const [unreadCheck] = useState(() => createUnreadCheck());

  // A newer server count replaces the shown one, whatever a check found (React's "adjusting state on a prop
  // change"). A failed read keeps the last known count.
  if (shown.readAt !== readAt) {
    const up = count !== null && shown.count !== null && count > shown.count;
    setShown({ count: count ?? shown.count, readAt, announcement: up ? announcementText(count) : "" });
  }

  useEffect(() => {
    unreadCheck.received();
  }, [unreadCheck, readAt]);

  useEffect(() => {
    async function onVisible() {
      if (document.visibilityState !== "visible") {
        return;
      }
      const found = await unreadCheck.check();
      if (found !== null) {
        setShown((current) => ({
          ...current,
          count: found,
          announcement: current.count !== null && found > current.count ? announcementText(found) : "",
        }));
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [unreadCheck]);

  return (
    <>
      <BellLink count={shown.count} className="md:hidden" />
      <BellPanel count={shown.count} />
      {/* Not role="status": the status pop-up is the page's one status (components/status). */}
      <span aria-live="polite" aria-atomic="true" className="sr-only">
        {shown.announcement}
      </span>
    </>
  );
}
