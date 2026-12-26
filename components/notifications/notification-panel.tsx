"use client";

import { CheckCheck } from "lucide-react";
import Link from "next/link";

import { Skeleton } from "@/components/ui/skeleton";
import type { LatestNotifications, NotificationView } from "@/lib/validation/notification";

import { NotificationRow } from "./notification-row";
import { LATEST_FAILED, MARK_ALL_FAILED, NO_LATEST, unreadText, VIEW_ALL } from "./notification-text";

// What the bell's panel shows (unit 6.2, the owner's UI change of 2026-12-27): the unread count with Mark all as
// read, the newest notifications, and View all. No state of its own; notification-bell.tsx reads and changes. See
// context/ui-context.md → Notifications.

export type PanelState = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; latest: LatestNotifications };

export const PANEL_TITLE_ID = "notification-panel-title";

const quietButtonClass =
  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink transition-colors duration-200 hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none";

export function NotificationPanel({
  state,
  busy,
  markAllFailed,
  onOpen,
  onMarkAll,
  onRetry,
  onViewAll,
}: {
  state: PanelState;
  busy: boolean;
  markAllFailed: boolean;
  onOpen: (item: NotificationView) => void;
  onMarkAll: () => void;
  onRetry: () => void;
  onViewAll: () => void;
}) {
  const latest = state.kind === "ready" ? state.latest : null;
  return (
    <>
      <div className="flex flex-col gap-1 border-b border-line px-4 py-3">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 id={PANEL_TITLE_ID} className="text-sm font-semibold text-ink">
              Notifications
            </h2>
            {latest && latest.items.length > 0 ? (
              <p className="text-xs text-ink-muted tabular-nums">{unreadText(latest.unread)}</p>
            ) : null}
          </div>
          {latest && latest.unread > 0 ? (
            <button type="button" disabled={busy} onClick={onMarkAll} className={quietButtonClass}>
              <CheckCheck className="size-4" aria-hidden="true" />
              Mark all as read
            </button>
          ) : null}
        </div>
        {markAllFailed ? (
          <p role="alert" className="text-xs text-error">
            {MARK_ALL_FAILED}
          </p>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" aria-busy={state.kind === "loading"}>
        {state.kind === "loading" ? (
          <div className="divide-y divide-line">
            <p className="sr-only">Loading</p>
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="flex h-20 items-start gap-3 px-4 py-3" aria-hidden="true">
                <Skeleton className="size-8 shrink-0 rounded-lg" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-56" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {state.kind === "failed" ? (
          <div className="flex items-center justify-between gap-3 px-4 py-6">
            <p role="alert" className="text-sm text-ink">
              {LATEST_FAILED}
            </p>
            <button type="button" onClick={onRetry} className={quietButtonClass}>
              Try again
            </button>
          </div>
        ) : null}
        {latest ? (
          latest.items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-ink-muted">{NO_LATEST}</p>
          ) : (
            <ul className="divide-y divide-line">
              {latest.items.map((item) => (
                <NotificationRow key={item.id} item={item} onOpen={() => onOpen(item)} />
              ))}
            </ul>
          )
        ) : null}
      </div>
      <Link
        href="/notifications"
        onClick={onViewAll}
        className="flex h-11 shrink-0 cursor-pointer items-center justify-center border-t border-line text-sm font-medium text-ink transition-colors duration-200 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset motion-reduce:transition-none"
      >
        {VIEW_ALL}
        <span className="sr-only"> notifications</span>
      </Link>
    </>
  );
}
