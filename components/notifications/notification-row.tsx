"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleAlert,
  Ellipsis,
  type LucideIcon,
  Mail,
  MailOpen,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { NotificationView } from "@/lib/validation/notification";

// One notification (unit 6.2). The title is a link stretched over the row, and the actions button sits above it,
// never inside it. An unread one is highlighted, with a medium title, a dot and the word "unread" for screen
// readers. On the page (`actions`) it has Mark as unread (or read) and Delete: from `md` two icon buttons with tooltips,
// on phones a menu. The bell's panel has neither. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, The Notifications page.

const ICONS: Record<NotificationView["icon"], { icon: LucideIcon; className: string }> = {
  nearing: { icon: TriangleAlert, className: "text-warning" },
  over: { icon: CircleAlert, className: "text-error" },
  expense: { icon: ArrowUpRight, className: "text-ink" },
  income: { icon: ArrowDownLeft, className: "text-ink" },
};

export type RowButton = "menu" | "toggle" | "delete";

export function rowButtonId(button: RowButton, id: string): string {
  return `notification-${button}-${id}`;
}

// An icon button named for its row, its short name shown on hover and on keyboard focus. While a change is being saved
// it ignores presses instead of being disabled, which would drop the keyboard focus.
function IconAction({
  id,
  label,
  title,
  icon: Icon,
  busy,
  onPress,
  className,
}: {
  id: string;
  label: string;
  title: string;
  icon: LucideIcon;
  busy: boolean;
  onPress: () => void;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        id={id}
        type="button"
        aria-label={`${label}: ${title}`}
        aria-disabled={busy || undefined}
        onClick={() => {
          if (!busy) {
            onPress();
          }
        }}
        className={cn(
          "flex size-9 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors duration-200 hover:bg-surface hover:text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none motion-reduce:transition-none",
          className,
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent sideOffset={4}>{label}</TooltipContent>
    </Tooltip>
  );
}

const itemClass = "min-h-11 cursor-pointer gap-2 rounded-lg px-2 text-sm sm:min-h-9";

export function NotificationRow({
  item,
  onOpen,
  actions,
}: {
  item: NotificationView;
  onOpen: () => void;
  // Each change says which button made it, so the next row's same one can take the focus.
  actions?: {
    busy: boolean;
    error: string | null;
    onToggleRead: (from: RowButton) => void;
    onDelete: (from: RowButton) => void;
  };
}) {
  const { icon: Icon, className } = ICONS[item.icon];
  const ToggleIcon = item.read ? Mail : MailOpen;
  const toggleLabel = item.read ? "Mark as unread" : "Mark as read";
  // The panel can be open over the page, so the two lists' IDs differ.
  const detailsId = `notification-${actions ? "details" : "latest"}-${item.id}`;
  return (
    <li
      className={cn(
        "relative flex min-h-16 items-start gap-3 px-4 py-3 transition-colors duration-200 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-focus has-[a:focus-visible]:ring-inset motion-reduce:transition-none",
        item.read ? "hover:bg-fill" : "bg-fill hover:bg-line",
        actions && "md:px-6",
      )}
    >
      <span
        className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", item.read ? "bg-fill" : "bg-surface")}
        aria-hidden="true"
      >
        <Icon className={cn("size-4", className)} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          href={item.href}
          aria-describedby={detailsId}
          onClick={onOpen}
          onAuxClick={(event) => {
            // A middle click opens it in a new tab.
            if (event.button === 1) {
              onOpen();
            }
          }}
          className={cn(
            "text-sm wrap-anywhere text-ink outline-none after:absolute after:inset-0",
            !item.read && "font-medium",
          )}
        >
          {item.title}
          {item.read ? null : <span className="sr-only">, unread</span>}
        </Link>
        <div id={detailsId} className="flex flex-col gap-0.5 text-xs text-ink-muted tabular-nums">
          <span>{item.detail}</span>
          <span>{item.time}</span>
        </div>
        {actions?.error ? (
          <p role="alert" className="text-xs text-error">
            {actions.error}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 self-center">
        {item.read ? null : <span className="size-2 rounded-full bg-action" aria-hidden="true" />}
        {actions ? (
          <div className="relative z-10 hidden items-center gap-1 md:flex">
            <IconAction
              id={rowButtonId("toggle", item.id)}
              label={toggleLabel}
              title={item.title}
              icon={ToggleIcon}
              busy={actions.busy}
              onPress={() => actions.onToggleRead("toggle")}
            />
            <IconAction
              id={rowButtonId("delete", item.id)}
              label="Delete"
              title={item.title}
              icon={Trash2}
              busy={actions.busy}
              onPress={() => actions.onDelete("delete")}
              className="hover:text-error"
            />
          </div>
        ) : null}
        {actions ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              id={rowButtonId("menu", item.id)}
              aria-label={`Actions for ${item.title}`}
              className="relative z-10 flex size-11 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors duration-200 hover:bg-surface hover:text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none motion-reduce:transition-none sm:size-8 md:hidden"
            >
              <Ellipsis className="size-5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem disabled={actions.busy} onSelect={() => actions.onToggleRead("menu")} className={itemClass}>
                <ToggleIcon className="size-4" aria-hidden="true" />
                {toggleLabel}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={actions.busy} variant="destructive" onSelect={() => actions.onDelete("menu")} className={itemClass}>
                <Trash2 className="size-4" aria-hidden="true" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </li>
  );
}
