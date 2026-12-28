import { NextResponse } from "next/server";

import { logActionError } from "@/lib/actions/result";
import { getSignedInUser } from "@/lib/auth/session";
import { countUnread } from "@/lib/db/notifications";

// The bell's check on returning to the tab (unit 6.2, Question E): how many notifications the signed-in user
// hasn't read. The proxy passes /api/* through, so this is the only check: no session, or one that still owes its
// 2FA code, gets 401. A Route Handler because it is a read, and Server Actions run one at a time. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, Freshness.

function answer(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(): Promise<NextResponse> {
  const user = await getSignedInUser();
  if (!user) {
    return answer({ error: { code: "NOT_SIGNED_IN", message: "Your session has ended. Sign in again." } }, 401);
  }
  try {
    return answer({ data: { count: await countUnread(user.userId) } });
  } catch (error) {
    logActionError("notifications", "unreadCount", error);
    return answer({ error: { code: "READ_FAILED", message: "Couldn't count your notifications." } }, 500);
  }
}
