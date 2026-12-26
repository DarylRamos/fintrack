import { NextResponse } from "next/server";

import { logActionError } from "@/lib/actions/result";
import { getSignedInUser } from "@/lib/auth/session";
import { latestNotifications } from "@/lib/db/notifications";
import { notificationView } from "@/lib/notifications/view";
import type { LatestNotifications } from "@/lib/validation/notification";

// The bell's panel (unit 6.2, the owner's UI change of 2026-12-27): the signed-in user's newest notifications,
// unread first, as finished text, read each time the panel opens. As unread-count, the proxy passes /api/* through, so this check is
// the only one. See context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, UI Change.

function answer(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(): Promise<NextResponse> {
  const user = await getSignedInUser();
  if (!user) {
    return answer({ error: { code: "NOT_SIGNED_IN", message: "Your session has ended. Sign in again." } }, 401);
  }
  try {
    const { items, unread, newestAt } = await latestNotifications(user.userId);
    const data: LatestNotifications = { items: items.map(notificationView), unread, newestAt };
    return answer({ data });
  } catch (error) {
    logActionError("notifications", "latest", error);
    return answer({ error: { code: "READ_FAILED", message: "Couldn't load your notifications." } }, 500);
  }
}
