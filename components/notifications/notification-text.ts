import type { NotificationFilter } from "@/lib/validation/notification";

// The Notifications page's and the bell's wording (unit 6.2). Pure, shared with the tests; a notification's own
// words are lib/notifications/view.ts's. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md.

export const EMPTY_NOTIFICATIONS =
  "No notifications yet. Alerts about your budgets and large transactions will appear here.";
// Unit 6.3: the empty page's link to the Settings page's card.
export const SETTINGS_LINK = "Notification settings";
export const SETTINGS_HREF = "/settings#notifications";
export const ALL_MARKED_READ = "All notifications marked as read.";
export const NOTIFICATION_DELETED = "Notification deleted.";
// Only when the change takes the row out of the filtered list.
export const MARKED_READ = "Marked as read.";
export const MARKED_UNREAD = "Marked as unread.";
export const UPDATE_FAILED = "Couldn't update this notification. Try again.";
export const MARK_ALL_FAILED = "Couldn't mark them as read. Try again.";

export const FILTER_LABELS: Record<NotificationFilter, string> = { all: "All", unread: "Unread", read: "Read" };
// Under a filter that matches none, when there are others.
export const EMPTY_FILTER: Record<Exclude<NotificationFilter, "all">, string> = {
  unread: "No unread notifications.",
  read: "No read notifications.",
};

const countFormat = new Intl.NumberFormat("en-US");

// The bell's panel (desktop).
export const NO_LATEST = "No notifications yet.";
export const LATEST_FAILED = "Couldn't load your notifications.";
export const VIEW_ALL = "View all";

// The toolbar's line: "3 unread" or "All read".
export function unreadText(unread: number): string {
  return unread === 0 ? "All read" : `${countFormat.format(unread)} unread`;
}

// The badge: one digit, then "9+".
export function badgeText(count: number): string {
  return count > 9 ? "9+" : String(count);
}

// What a screen reader hears when the count goes up.
export function announcementText(count: number): string {
  return `${countFormat.format(count)} unread ${count === 1 ? "notification" : "notifications"}`;
}

export function notificationsHref(page: number, filter: NotificationFilter = "all"): string {
  const params = new URLSearchParams();
  if (filter !== "all") {
    params.set("show", filter);
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  return params.size > 0 ? `/notifications?${params}` : "/notifications";
}
