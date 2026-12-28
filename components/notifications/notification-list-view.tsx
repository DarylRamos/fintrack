"use client";

import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
  type NotificationResult,
} from "@/app/(app)/notifications/actions";
import { Pager } from "@/components/pager/pager";
import { settingsOutlineButtonClass } from "@/components/settings/styles";
import { StatusToast, useStatusMessage } from "@/components/status/status-message";
import { historyRangeText } from "@/components/transactions/history-text";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { NOTIFICATION_FILTERS, type NotificationFilter, type NotificationView } from "@/lib/validation/notification";

import { NotificationRow, type RowButton, rowButtonId } from "./notification-row";
import {
  ALL_MARKED_READ,
  EMPTY_FILTER,
  EMPTY_NOTIFICATIONS,
  FILTER_LABELS,
  MARK_ALL_FAILED,
  MARKED_READ,
  MARKED_UNREAD,
  NOTIFICATION_DELETED,
  notificationsHref,
  SETTINGS_HREF,
  SETTINGS_LINK,
  unreadText,
  UPDATE_FAILED,
} from "./notification-text";

// The Notifications page's content (unit 6.2): the filter, how many are unread with Mark all as read, one card of rows,
// the pager; or the empty state. Every change is a Server Action whose answer re-renders the page and the bell, so
// this keeps no copy of the list. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, The Notifications page.

// A network failure rejects; it reads like any other failure.
async function succeeded(action: Promise<NotificationResult>): Promise<boolean> {
  try {
    return "data" in (await action);
  } catch {
    return false;
  }
}

// All, Unread or Read, as the dashboard's period tabs. Links, so each is its own address; a new filter starts at page 1.
function FilterTabs({ filter }: { filter: NotificationFilter }) {
  return (
    <nav aria-label="Show">
      <ul className="grid h-11 w-full grid-cols-3 gap-1 rounded-md bg-fill p-1 sm:h-9 sm:w-72">
        {NOTIFICATION_FILTERS.map((option) => (
          <li key={option} className="flex">
            <Link
              href={notificationsHref(1, option)}
              aria-current={option === filter ? "true" : undefined}
              className={cn(
                "flex w-full items-center justify-center rounded-sm text-sm font-medium transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-fill motion-reduce:transition-none",
                option === filter ? "bg-action text-on-action" : "text-ink hover:bg-surface",
              )}
            >
              {FILTER_LABELS[option]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function NotificationListView({
  items,
  filter,
  total,
  unread,
  page,
  pageCount,
  pageSize,
  newestAt,
}: {
  items: readonly NotificationView[];
  filter: NotificationFilter;
  total: number;
  unread: number;
  page: number;
  pageCount: number;
  pageSize: number;
  newestAt: string | null;
}) {
  const { message, messageKey, show } = useStatusMessage();
  const [pending, startTransition] = useTransition();
  // The row whose change failed, or "all" for Mark all as read.
  const [failed, setFailed] = useState<string | null>(null);
  const unreadLine = useRef<HTMLParagraphElement>(null);
  // A row on its way out (deleted, or no longer matching the filter) and the button that takes the focus once it is
  // gone (null: the title).
  const leaving = useRef<{ id: string; focus: string | null } | null>(null);
  const focusUnreadLine = useRef(false);

  useEffect(() => {
    const wait = leaving.current;
    if (wait && !items.some((item) => item.id === wait.id)) {
      leaving.current = null;
      const button = wait.focus ? document.getElementById(wait.focus) : null;
      if (button) {
        button.focus();
      } else {
        const title = document.querySelector<HTMLElement>("#main h1");
        title?.setAttribute("tabindex", "-1");
        title?.focus();
      }
    }
    if (focusUnreadLine.current && unread === 0) {
      focusUnreadLine.current = false;
      unreadLine.current?.focus();
    }
  }, [items, unread]);

  function change(id: string, action: () => Promise<NotificationResult>, done?: string) {
    setFailed(null);
    show(null);
    startTransition(async () => {
      const ok = await succeeded(action());
      startTransition(() => {
        if (!ok) {
          leaving.current = null;
          setFailed(id);
        } else if (done) {
          show(done);
        }
      });
    });
  }

  function leave(index: number, from: RowButton) {
    const next = items[index + 1] ?? items[index - 1];
    leaving.current = { id: items[index].id, focus: next ? rowButtonId(from, next.id) : null };
  }

  function remove(index: number, from: RowButton) {
    const { id } = items[index];
    leave(index, from);
    change(id, () => deleteNotification(id), NOTIFICATION_DELETED);
  }

  function toggleRead(index: number, from: RowButton) {
    const { id, read } = items[index];
    // Under Unread or Read the row no longer matches, so it goes, and the pop-up says why.
    const goes = filter !== "all";
    if (goes) {
      leave(index, from);
    }
    const done = read ? MARKED_UNREAD : MARKED_READ;
    change(id, () => (read ? markNotificationUnread(id) : markNotificationRead(id)), goes ? done : undefined);
  }

  function markAll() {
    if (newestAt === null) {
      return;
    }
    setFailed(null);
    show(null);
    focusUnreadLine.current = true;
    startTransition(async () => {
      const ok = await succeeded(markAllNotificationsRead(newestAt));
      startTransition(() => {
        if (ok) {
          show(ALL_MARKED_READ);
        } else {
          focusUnreadLine.current = false;
          setFailed("all");
        }
      });
    });
  }

  // Opening one marks it as read while the browser goes to its page. A failure only leaves it unread.
  function open(item: NotificationView) {
    if (!item.read) {
      startTransition(async () => {
        await succeeded(markNotificationRead(item.id));
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <StatusToast message={message} messageKey={messageKey} onDismiss={() => show(null)} />
      {newestAt === null ? (
        <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
          <p className="text-sm text-ink">{EMPTY_NOTIFICATIONS}</p>
          <Link href={SETTINGS_HREF} className={cn(settingsOutlineButtonClass, "mt-4")}>
            {SETTINGS_LINK}
          </Link>
        </section>
      ) : (
        <>
          <FilterTabs filter={filter} />
          <div className="flex flex-col gap-1">
            <div className="flex min-h-11 items-center justify-between gap-3 sm:min-h-9">
              <p ref={unreadLine} tabIndex={-1} className="text-xs text-ink-muted tabular-nums outline-none">
                {unreadText(unread)}
              </p>
              {unread > 0 ? (
                <button type="button" disabled={pending} onClick={markAll} className={settingsOutlineButtonClass}>
                  <CheckCheck className="size-4" aria-hidden="true" />
                  Mark all as read
                </button>
              ) : null}
            </div>
            {failed === "all" ? (
              <p role="alert" className="text-sm text-error">
                {MARK_ALL_FAILED}
              </p>
            ) : null}
          </div>
          <section
            aria-labelledby="notifications-heading"
            className="overflow-hidden rounded-lg border border-line bg-surface"
          >
            <h2 id="notifications-heading" className="sr-only">
              Your notifications
            </h2>
            {items.length === 0 && filter !== "all" ? (
              <p className="p-4 text-sm text-ink md:p-6">{EMPTY_FILTER[filter]}</p>
            ) : (
              // A label closes when the pointer leaves its icon, so it never covers the icons of the row above.
              <TooltipProvider delayDuration={200} disableHoverableContent>
                <ul className="divide-y divide-line">
                  {items.map((item, index) => (
                    <NotificationRow
                      key={item.id}
                      item={item}
                      onOpen={() => open(item)}
                      actions={{
                        busy: pending,
                        error: failed === item.id ? UPDATE_FAILED : null,
                        onToggleRead: (from) => toggleRead(index, from),
                        onDelete: (from) => remove(index, from),
                      }}
                    />
                  ))}
                </ul>
              </TooltipProvider>
            )}
          </section>
          <Pager
            page={page}
            pageCount={pageCount}
            rangeText={historyRangeText(page, pageSize, items.length, total)}
            hrefFor={(target) => notificationsHref(target, filter)}
          />
        </>
      )}
    </div>
  );
}
