import { Suspense } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/lib/auth/session";
import { listNotifications, NOTIFICATIONS_PAGE_SIZE } from "@/lib/db/notifications";
import { notificationView } from "@/lib/notifications/view";
import { notificationFilterParam, notificationPageParam } from "@/lib/validation/notification";

import { NotificationListView } from "./notification-list-view";

// The Notifications page's content (unit 6.2), read at request time behind Suspense so the page shell stays
// static. The words are made here, on the server; the view gets finished text.
async function Notifications({ searchParams }: { searchParams: PageProps<"/notifications">["searchParams"] }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const filter = notificationFilterParam(params.show);
  const list = await listNotifications(user.userId, notificationPageParam(params.page), filter);
  return (
    <NotificationListView
      items={list.items.map(notificationView)}
      filter={filter}
      total={list.total}
      unread={list.unread}
      page={list.page}
      pageCount={list.pageCount}
      pageSize={NOTIFICATIONS_PAGE_SIZE}
      newestAt={list.newestAt}
    />
  );
}

function NotificationListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <Skeleton className="h-11 w-full rounded-md sm:h-9 sm:w-72" />
      <div className="flex min-h-11 items-center justify-between gap-3 sm:min-h-9">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-11 w-40 rounded-lg sm:h-9" />
      </div>
      <div className="divide-y divide-line rounded-lg border border-line bg-surface">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex min-h-16 items-start gap-3 px-4 py-3 md:px-6">
            <Skeleton className="size-8 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-2 py-0.5">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-64 max-w-full" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotificationList({ searchParams }: { searchParams: PageProps<"/notifications">["searchParams"] }) {
  return (
    <Suspense fallback={<NotificationListSkeleton />}>
      <Notifications searchParams={searchParams} />
    </Suspense>
  );
}
