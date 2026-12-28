import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";

// The Settings page's Notifications form (unit 6.3) and the Profile page's currency helper.
vi.mock("@/app/(app)/profile/actions", () => ({ updateProfile: vi.fn() }));
vi.mock("@/app/(app)/settings/notification-actions", () => ({ updateNotificationPreferences: vi.fn() }));

import { CURRENCY_DESCRIPTION, currencyDescription } from "@/components/profile/profile-form";
import { NotificationsForm } from "@/components/settings/notifications-form";

const base = { currency: "SGD" as const, budgetAlerts: true, significantAlerts: false, significantAmount: null };

const switches = (html: string) => [...html.matchAll(/role="switch"[^>]*aria-checked="(\w+)"/g)].map((match) => match[1]);

describe("NotificationsForm", () => {
  test("the defaults: budget alerts on, large transactions off, no amount", () => {
    const html = renderToStaticMarkup(<NotificationsForm initial={base} />);
    expect(switches(html)).toEqual(["true", "false"]);
    expect(html).not.toContain("large-transactions-amount");
    for (const id of ["budget-alerts", "large-transactions"]) {
      expect(html).toContain(`for="${id}"`);
      expect(html).toContain(`aria-describedby="${id}-help"`);
    }
  });

  test("on: the amount in the preferred currency", () => {
    const html = renderToStaticMarkup(
      <NotificationsForm initial={{ ...base, significantAlerts: true, significantAmount: "1000.00" }} />,
    );
    expect(switches(html)).toEqual(["true", "true"]);
    expect(html).toContain('id="large-transactions-amount"');
    expect(html).toContain("In your preferred currency, SGD.");
  });
});

test("the currency helper names what a change converts", () => {
  expect(currencyDescription(0)).toBe(CURRENCY_DESCRIPTION);
  expect(currencyDescription(1)).toMatch(/converts your budget limit at the latest rate\.$/);
  expect(currencyDescription(0, true)).toMatch(/converts your large-transaction amount at the latest rate\.$/);
  expect(currencyDescription(3, true)).toMatch(/converts your 3 budget limits and your large-transaction amount at the latest rate\.$/);
});
