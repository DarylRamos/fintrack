"use server";

import { refresh } from "next/cache";

import { type ActionResult, failure, logActionError } from "@/lib/actions/result";
import { getSignedInUser } from "@/lib/auth/session";
import * as notifications from "@/lib/db/notifications";
import { markAllUpToSchema, notificationIdSchema } from "@/lib/validation/notification";

// Reading, marking and deleting the user's notifications (unit 6.2). Each is a public endpoint: a session that
// finished 2FA first (invariant 6), then Zod, then the data layer with the session's user ID. Another user's
// notification answers as a missing one. `refresh()` re-renders the page and the layout's bell with the answer; the
// Notifications page has no form a refresh could reset. Never logs subjects, amounts or IDs. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Reading and marking.

export type NotificationErrorCode = "NOT_SIGNED_IN" | "INVALID_INPUT" | "NOT_FOUND" | "SAVE_FAILED";

export type NotificationResult = ActionResult<null, NotificationErrorCode>;

const MESSAGES: Record<NotificationErrorCode, string> = {
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  INVALID_INPUT: "Couldn't update your notifications. Reload the page and try again.",
  NOT_FOUND: "This notification no longer exists.",
  SAVE_FAILED: "Couldn't update your notifications. Try again.",
};

function notificationFailure(code: NotificationErrorCode): NotificationResult {
  return failure(code, MESSAGES[code]);
}

async function changeOne(
  action: string,
  id: unknown,
  change: (userId: string, id: string) => Promise<boolean>,
): Promise<NotificationResult> {
  const user = await getSignedInUser();
  if (!user) {
    return notificationFailure("NOT_SIGNED_IN");
  }
  const parsed = notificationIdSchema.safeParse(id);
  if (!parsed.success) {
    return notificationFailure("NOT_FOUND");
  }
  let found: boolean;
  try {
    found = await change(user.userId, parsed.data);
  } catch (error) {
    logActionError("notifications", action, error);
    return notificationFailure("SAVE_FAILED");
  }
  if (!found) {
    return notificationFailure("NOT_FOUND");
  }
  refresh();
  return { data: null };
}

export async function markNotificationRead(id: unknown): Promise<NotificationResult> {
  return changeOne("markRead", id, notifications.markRead);
}

export async function markNotificationUnread(id: unknown): Promise<NotificationResult> {
  return changeOne("markUnread", id, notifications.markUnread);
}

export async function deleteNotification(id: unknown): Promise<NotificationResult> {
  return changeOne("deleteNotification", id, notifications.deleteNotification);
}

export async function markAllNotificationsRead(upTo: unknown): Promise<NotificationResult> {
  const user = await getSignedInUser();
  if (!user) {
    return notificationFailure("NOT_SIGNED_IN");
  }
  const parsed = markAllUpToSchema.safeParse(upTo);
  if (!parsed.success) {
    return notificationFailure("INVALID_INPUT");
  }
  try {
    await notifications.markAllRead(user.userId, parsed.data);
  } catch (error) {
    logActionError("notifications", "markAllRead", error);
    return notificationFailure("SAVE_FAILED");
  }
  refresh();
  return { data: null };
}
