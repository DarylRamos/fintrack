import type { Metadata } from "next";

import { PageHeader } from "@/components/app-shell/page-header";
import { NotificationsCard } from "@/components/settings/notifications-card";
import { SecurityCard } from "@/components/settings/security-card";

export const metadata: Metadata = {
  title: "Settings",
};

// Settings. Unit 1.4 adds the first section, Security (two-factor authentication), and unit 6.3 the second,
// Notifications; later phases add privacy and themes. See
// context/feature-specs/phase-1/1.4-authenticator-app-2fa.md and
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Preferences.
export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" />
      <SecurityCard />
      <NotificationsCard />
    </div>
  );
}
