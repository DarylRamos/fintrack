import { z } from "zod";

import { moneyShape, withCanonicalAmount } from "@/lib/validation/money";

// The Settings page's Notifications card (unit 6.3), shared by its form (browser) and updateNotificationPreferences
// (server). Holds no secrets. The amount and its messages are unit 2.1's; the currency is always the preferred one
// (the form sends the one it was shown, and the data layer refuses a save when it has changed). See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Preferences.

export const notificationPreferencesSchema = z
  .object({ budgetAlerts: z.boolean(), significantAlerts: z.boolean(), ...moneyShape })
  // With the switch off its amount is hidden, so it isn't checked, and the save leaves the stored one alone.
  .transform((value, ctx) => (value.significantAlerts ? withCanonicalAmount(value, ctx) : { ...value, amount: "" }));

export type NotificationPreferencesInput = z.input<typeof notificationPreferencesSchema>;
export type NotificationPreferencesValues = z.output<typeof notificationPreferencesSchema>;
