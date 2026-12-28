import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { NotificationList } from "@/components/notifications/notification-list";

// The tab title stays generic: no count and no names.
export const metadata: Metadata = {
  title: "Notifications",
};

// The user's alerts, newest first (unit 6.2), opened from the header's bell; not in the sidebar. The address's
// page is runtime data, so it is read inside the list's Suspense. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md, The Notifications page.
export default function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Notifications" />
      <NotificationList searchParams={searchParams} />
    </div>
  );
}
