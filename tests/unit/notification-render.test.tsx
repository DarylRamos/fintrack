import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn() }),
  usePathname: () => "/notifications",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/(app)/notifications/actions", () => ({
  markNotificationRead: vi.fn(),
  markNotificationUnread: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  deleteNotification: vi.fn(),
}));
// The menu opens in a portal; here its items render in place, so a row's choices can be read.
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div role="menu">{children}</div>,
  DropdownMenuItem: ({ children }: { children: React.ReactNode }) => <div role="menuitem">{children}</div>,
  DropdownMenuTrigger: ({ children, ...props }: React.ComponentProps<"button">) => <button {...props}>{children}</button>,
}));

import { HEADER_ROOM } from "@/components/app-shell/header-room";
import { PageHeader } from "@/components/app-shell/page-header";
import { DetailSkeleton } from "@/components/details/detail-parts";
import { BellLink, NotificationBell } from "@/components/notifications/notification-bell";
import { NotificationListView } from "@/components/notifications/notification-list-view";
import { NotificationPanel, type PanelState } from "@/components/notifications/notification-panel";
import { announcementText, EMPTY_NOTIFICATIONS, notificationsHref } from "@/components/notifications/notification-text";
import type { NotificationFilter, NotificationView } from "@/lib/validation/notification";

// The bell, the greeting and the Notifications page (unit 6.2), rendered with react-dom/server. See
// context/feature-specs/phase-6/6.2-notifications-and-notification-center.md.

function item(overrides: Partial<NotificationView> = {}): NotificationView {
  return {
    id: "n1",
    icon: "over",
    title: "Groceries is over budget",
    detail: "SGD 425.00 of SGD 400.00 spent in December 2026 · 106%",
    href: "/budgets/b1",
    time: "26 Dec 2026, 14:05",
    read: false,
    ...overrides,
  };
}

interface Overrides {
  unread?: number;
  total?: number;
  page?: number;
  pageCount?: number;
  filter?: NotificationFilter;
  newestAt?: string | null;
}

function list(items: NotificationView[], overrides: Overrides = {}) {
  return renderToStaticMarkup(
    <NotificationListView
      items={items}
      filter={overrides.filter ?? "all"}
      total={overrides.total ?? items.length}
      unread={overrides.unread ?? items.filter((entry) => !entry.read).length}
      page={overrides.page ?? 1}
      pageCount={overrides.pageCount ?? 1}
      pageSize={50}
      newestAt={overrides.newestAt ?? (items.length > 0 ? "2026-12-26T06:05:00.000Z" : null)}
    />,
  );
}

describe("the panel", () => {
  const panel = (state: PanelState, markAllFailed = false) =>
    renderToStaticMarkup(
      <NotificationPanel
        state={state}
        busy={false}
        markAllFailed={markAllFailed}
        onOpen={vi.fn()}
        onMarkAll={vi.fn()}
        onRetry={vi.fn()}
        onViewAll={vi.fn()}
      />,
    );
  const ready = (items: NotificationView[], unread: number): PanelState => ({
    kind: "ready",
    latest: { items, unread, newestAt: items.length > 0 ? "2026-12-26T06:05:00.000Z" : null },
  });

  test("the newest ones with no row menu, the count, Mark all as read and View all", () => {
    const html = panel(ready([item(), item({ id: "n2", read: true })], 12));
    expect(html).toContain("12 unread");
    expect(html).toContain("Mark all as read");
    expect(html).not.toContain("Actions for");
    expect(html).toContain('href="/budgets/b1"');
    expect(html).toMatch(/<a [^>]*href="\/notifications"[^>]*>View all/);
  });

  test("nothing unread, nothing at all, loading and failed; View all stays", () => {
    expect(panel(ready([item({ read: true })], 0))).not.toContain("Mark all as read");
    const empty = panel(ready([], 0));
    expect(empty).toContain("No notifications yet.");
    expect(empty).not.toContain("All read");
    expect(panel({ kind: "loading" })).toContain('aria-busy="true"');
    expect(panel({ kind: "failed" })).toContain("Try again");
    expect(panel(ready([item()], 1), true)).toContain("Couldn&#x27;t mark them as read. Try again.");
    for (const html of [empty, panel({ kind: "loading" }), panel({ kind: "failed" })]) {
      expect(html).toContain("View all");
    }
  });
});

describe("the bell", () => {
  const badge = (count: number | null) =>
    /<span class="absolute[^"]*">([^<]*)</.exec(renderToStaticMarkup(<BellLink count={count} />))?.[1] ?? null;

  test("the badge: none at zero or unknown, the number, then 9+", () => {
    expect([null, 0, 1, 9, 10, 120].map(badge)).toEqual([null, null, "1", "9", "9+", "9+"]);
  });

  test("the link's name has the true number", () => {
    expect(renderToStaticMarkup(<BellLink count={12} />)).toContain(">Notifications, 12 unread<");
    expect(renderToStaticMarkup(<BellLink count={0} />)).toContain(">Notifications<");
  });

  test("nothing is announced on load", () => {
    const html = renderToStaticMarkup(<NotificationBell count={3} readAt={1} />);
    expect(html).toMatch(/<span aria-live="polite"[^>]*><\/span>/);
    expect(announcementText(1)).toBe("1 unread notification");
    expect(announcementText(3)).toBe("3 unread notifications");
  });
});

describe("the header", () => {
  test("the page header and its skeleton keep the same room", () => {
    const expected = `<header class="flex items-start ${HEADER_ROOM}">`;
    expect(renderToStaticMarkup(<PageHeader title="Budgets" />)).toContain(expected);
    expect(
      renderToStaticMarkup(<DetailSkeleton parent={{ title: "Budgets", href: "/budgets" }} buttons={2} />),
    ).toContain(expected);
  });
});

describe("the list", () => {
  test("an unread row says so in words, with Mark as read and Delete", () => {
    const html = list([item()]);
    expect(html).toContain('href="/budgets/b1"');
    expect(html).toContain('Groceries is over budget<span class="sr-only">, unread</span>');
    expect(html).toContain("font-medium");
    expect(html).toContain('aria-label="Actions for Groceries is over budget"');
    expect(html).toMatch(/role="menuitem">.*Mark as read<\/div>.*Delete<\/div>/);
    expect(html).toContain("1 unread");
    expect(html).toContain("Mark all as read");
  });

  test("a read row has no dot and offers Mark as unread", () => {
    const html = list([item({ read: true })]);
    expect(html).not.toContain(", unread");
    expect(html).not.toContain("size-2 rounded-full");
    expect(html).toContain("Mark as unread");
    expect(html).toContain("All read");
    expect(html).not.toContain("Mark all as read");
  });

  test("an unread row is highlighted, a read one isn't", () => {
    expect(list([item()])).toMatch(/<li class="[^"]* bg-fill hover:bg-line/);
    expect(list([item({ read: true })])).toMatch(/<li class="[^"]* hover:bg-fill/);
    expect(list([item({ read: true })])).not.toMatch(/<li class="[^"]* bg-fill/);
  });

  test("from md, two icon buttons named for their row; on phones the menu", () => {
    const html = list([item(), item({ id: "n2", title: "Large expense: Laptop", read: true })]);
    for (const name of [
      "Mark as read: Groceries is over budget",
      "Delete: Groceries is over budget",
      "Mark as unread: Large expense: Laptop",
      "Delete: Large expense: Laptop",
    ]) {
      expect(html).toContain(`aria-label="${name}"`);
    }
    expect(html).toContain("hidden items-center gap-1 md:flex");
    expect(html).toMatch(/aria-label="Actions for [^>]*md:hidden|md:hidden[^>]*aria-label="Actions for /);
  });

  test("the filter marks the current choice, and keeps its place in the pager", () => {
    const html = list([item()], { filter: "unread", page: 1, pageCount: 2, total: 60 });
    expect(html).toMatch(/<a [^>]*aria-current="true"[^>]*>Unread</);
    expect(html.match(/aria-current/g)).toHaveLength(1);
    expect(html).toContain('href="/notifications?show=unread&amp;page=2"');
    expect(notificationsHref(1)).toBe("/notifications");
    expect(notificationsHref(1, "read")).toBe("/notifications?show=read");
  });

  test("a filter with no match says so and keeps the filter", () => {
    for (const [filter, text] of [["unread", "No unread notifications."], ["read", "No read notifications."]] as const) {
      const html = list([], { filter, newestAt: "2026-12-26T06:05:00.000Z" });
      expect(html).toContain(text);
      expect(html).toContain('aria-label="Show"');
      expect(html).not.toContain(EMPTY_NOTIFICATIONS);
    }
  });

  test("the actions button is never inside the link", () => {
    expect(list([item()])).not.toMatch(/<a [^>]*>(?:(?!<\/a>).)*<button/);
  });

  test("the empty state, with no toolbar", () => {
    const html = list([]);
    expect(html).toContain(EMPTY_NOTIFICATIONS);
    expect(html).not.toContain("<button");
    expect(html).not.toContain('aria-label="Show"');
  });

  test("the pager keeps its place", () => {
    const html = list([item()], { page: 2, pageCount: 3, total: 112 });
    expect(html).toContain("Showing 51–51 of 112");
    expect(html).toContain('href="/notifications"');
    expect(html).toContain('href="/notifications?page=3"');
    expect(list([item()])).not.toContain('aria-label="Pages"');
  });
});
