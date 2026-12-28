"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { type ActionResult, failure, logActionError } from "@/lib/actions/result";
import { getSignedInUser } from "@/lib/auth/session";
import { type NotificationPreferences, saveNotificationPreferences } from "@/lib/db/profiles";
import { notificationPreferencesSchema } from "@/lib/validation/notification-preferences";

// Saving the Settings page's Notifications card (unit 6.3). A public endpoint: a session that finished 2FA first
// (invariant 6), then Zod, then the data layer with the session's user ID (never one from input). Apart from
// actions.ts, whose actions are 2FA's and answer with auth's codes. See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Preferences.

export type NotificationPreferencesErrorCode = "NOT_SIGNED_IN" | "INVALID_INPUT" | "STALE" | "SAVE_FAILED";
export type NotificationPreferencesResult = ActionResult<NotificationPreferences, NotificationPreferencesErrorCode>;

export async function updateNotificationPreferences(input: unknown): Promise<NotificationPreferencesResult> {
  const user = await getSignedInUser();
  if (!user) {
    return failure("NOT_SIGNED_IN", "Your session has ended. Sign in again.");
  }
  const parsed = notificationPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return failure("INVALID_INPUT", "Check the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  }
  let saved: NotificationPreferences | { error: "currency" };
  try {
    saved = await saveNotificationPreferences(user.userId, parsed.data);
  } catch (error) {
    logActionError("settings", "updateNotificationPreferences", error);
    return failure("SAVE_FAILED", "Couldn't save your notification settings. Try again.");
  }
  if ("error" in saved) {
    return failure("STALE", "Your preferred currency changed. Reload and try again.");
  }
  // Pages already visited read the new values, such as the Profile page's currency helper, which mentions the amount.
  refresh();
  return { data: saved };
}
