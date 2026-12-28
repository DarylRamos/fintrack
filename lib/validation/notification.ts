import { z } from "zod";

// What the Notifications page, the bell's panel and their actions accept (unit 6.2). Holds no secrets. Whether a
// notification is the user's own is the data layer's check. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Reading and marking.

// A notification as the pages show it: finished text (lib/notifications/view.ts).
const notificationViewSchema = z.object({
  id: z.uuid(),
  icon: z.enum(["nearing", "over", "expense", "income"]),
  title: z.string(),
  detail: z.string(),
  href: z.string().regex(/^\/(?:budgets|transactions)\//),
  // "26 Dec 2026, 14:05"
  time: z.string(),
  read: z.boolean(),
});
export type NotificationView = z.output<typeof notificationViewSchema>;

// The bell's panel: the answer of GET /api/notifications/latest.
export const latestSchema = z.object({
  items: z.array(notificationViewSchema),
  unread: z.number().int().nonnegative(),
  // The newest one's time (ISO), or null with none: the limit of "Mark all as read".
  newestAt: z.iso.datetime().nullable(),
});
export type LatestNotifications = z.output<typeof latestSchema>;

export const notificationIdSchema = z.uuid();

// "Mark all as read" covers those raised up to this moment: the newest one's time when the page was rendered.
export const markAllUpToSchema = z.iso.datetime();

// The page's filter, the address's `show`. Anything else reads as all.
export const NOTIFICATION_FILTERS = ["all", "unread", "read"] as const;
export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number];

export function notificationFilterParam(value: string | string[] | undefined): NotificationFilter {
  const text = Array.isArray(value) ? value[0] : value;
  return NOTIFICATION_FILTERS.find((filter) => filter === text) ?? "all";
}

// The address's `page`. Anything but a whole number from 1 reads as the first page; one past the end is the data
// layer's to settle (it shows the last).
export function notificationPageParam(value: string | string[] | undefined): number {
  const text = Array.isArray(value) ? value[0] : value;
  return text !== undefined && /^[1-9]\d{0,5}$/.test(text) ? Number(text) : 1;
}
