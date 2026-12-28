import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { getNotificationPreferences } from "@/lib/db/profiles";

import { NotificationsForm } from "./notifications-form";

// Settings → Notifications (unit 6.3): which alerts the user gets. Streams in behind Suspense, as Security;
// `id` is the target of the Notifications page's "Notification settings" link. See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Preferences.
async function Preferences() {
  const user = await requireUser();
  const preferences = await getNotificationPreferences(user.userId);
  // A changed preferred currency converts the amount, so the form starts again from the stored values.
  return <NotificationsForm key={preferences.currency} initial={preferences} />;
}

function PreferencesSkeleton() {
  return (
    <div className="flex max-w-md flex-col gap-5" aria-hidden="true">
      {[0, 1].map((index) => (
        <div key={index} className="flex min-h-11 items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <Skeleton className="h-5 w-8 rounded-full" />
        </div>
      ))}
      <Skeleton className="h-11 w-full rounded-lg sm:h-9 sm:w-16" />
    </div>
  );
}

export function NotificationsCard() {
  return (
    <section
      id="notifications"
      aria-labelledby="notification-settings-heading"
      className="flex scroll-mt-20 flex-col gap-5 rounded-lg border border-line bg-surface p-4 md:p-6"
    >
      <h2 id="notification-settings-heading" className="text-base font-semibold text-ink">
        Notifications
      </h2>
      <div className="border-t border-line pt-5">
        <Suspense fallback={<PreferencesSkeleton />}>
          <Preferences />
        </Suspense>
      </div>
    </section>
  );
}
