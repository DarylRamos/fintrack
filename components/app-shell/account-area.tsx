import { Suspense } from "react";

import { BellLink, NotificationBell } from "@/components/notifications/notification-bell";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { countUnread } from "@/lib/db/notifications";
import { getProfile } from "@/lib/db/profiles";

import { UserMenu } from "./user-menu";

// The header's right side: the bell and the account menu (unit 6.2; the greeting and the Settings icon went with
// the owner's UI change of 2026-12-27). The layout renders it once. What needs the session streams in behind its
// own Suspense, so a slow read never holds back the rest. See context/ui-context.md → Page Header.

function logReadError(what: string, error: unknown): void {
  const name = error instanceof Error ? error.name : "UnknownError";
  console.error(`${what}: ${name}`);
}

// The display name, or null when it can't be read (database unreachable, or the production
// migration not applied yet): the shell never becomes an error page because of a name (unit 1.5).
// Logs only the error's name.
async function displayNameFor(userId: string): Promise<string | null> {
  try {
    return (await getProfile(userId)).displayName;
  } catch (error) {
    logReadError("[profile] account menu could not read the profile", error);
    return null;
  }
}

// The bell with its count; without one when it can't be read (the same rule as the name).
async function BellWithCount() {
  const user = await requireUser();
  let count: number | null = null;
  try {
    count = await countUnread(user.userId);
  } catch (error) {
    logReadError("[notifications] the bell could not read the count", error);
  }
  // Tells one server render from the next.
  const readAt = new Date().getTime();
  return <NotificationBell count={count} readAt={readAt} />;
}

// Reads the session at request time, so it streams in behind Suspense while the rest of the header
// stays in the static shell. The skeleton has the menu's size, so nothing shifts. The proxy keeps
// signed-out browsers off app pages; if the session ends between the proxy and this render,
// requireUser() sends the browser to sign-in (unit 1.2a).
async function AccountMenu() {
  const user = await requireUser();
  return <UserMenu email={user.email} displayName={await displayNameFor(user.userId)} />;
}

export function AccountArea() {
  return (
    <div className="flex min-h-11 shrink-0 items-center justify-end gap-2">
      <Suspense fallback={<BellLink count={null} />}>
        <BellWithCount />
      </Suspense>
      <Suspense
        fallback={
          <span className="flex size-11 items-center justify-center">
            <Skeleton className="size-9 rounded-full md:size-11" />
          </span>
        }
      >
        <AccountMenu />
      </Suspense>
    </div>
  );
}
