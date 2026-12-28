"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { type Control, Controller, useWatch } from "react-hook-form";

import { updateNotificationPreferences } from "@/app/(app)/settings/notification-actions";
import { FormAlert } from "@/components/auth/form-alert";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { MoneyFields } from "@/components/money/money-fields";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { NotificationPreferences } from "@/lib/db/profiles";
import {
  notificationPreferencesSchema,
  type NotificationPreferencesInput,
  type NotificationPreferencesValues,
} from "@/lib/validation/notification-preferences";

import { settingsPrimaryButtonClass } from "./styles";

const SAVED_FOR_MS = 4000;

export const BUDGET_ALERTS_HELP = "When spending reaches a budget's alert level or goes over its limit.";
export const LARGE_TRANSACTIONS_HELP = "When an income or expense is above an amount you choose.";

export function largeAmountHelp(currency: string): string {
  return `In your preferred currency, ${currency}. Other currencies are converted at the entry's date.`;
}

function toInput(preferences: NotificationPreferences): NotificationPreferencesInput {
  return {
    budgetAlerts: preferences.budgetAlerts,
    significantAlerts: preferences.significantAlerts,
    amount: preferences.significantAmount ?? "",
    currency: preferences.currency,
  };
}

// One alert's switch: its name and what it means on the left, both read with the switch.
function AlertSwitch({
  control,
  name,
  id,
  label,
  help,
}: {
  control: Control<NotificationPreferencesInput, unknown, NotificationPreferencesValues>;
  name: "budgetAlerts" | "significantAlerts";
  id: string;
  label: string;
  help: string;
}) {
  return (
    <div className="flex min-h-11 items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <Label htmlFor={id} className="cursor-pointer text-sm font-medium text-ink">
          {label}
        </Label>
        <p id={`${id}-help`} className="text-xs text-ink-muted">
          {help}
        </p>
      </div>
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Switch
            id={id}
            ref={field.ref}
            checked={field.value}
            onCheckedChange={field.onChange}
            onBlur={field.onBlur}
            aria-describedby={`${id}-help`}
            // A 44px target around the small switch, and an off track dark enough to see (3:1).
            className="mt-0.5 cursor-pointer after:-inset-y-3.5 data-unchecked:bg-ink-muted dark:data-unchecked:bg-ink-muted"
          />
        )}
      />
    </div>
  );
}

// The Notifications card's form (unit 6.3): two switches, the large-transaction amount while its switch is on, and
// one Save button, behaving as the Profile page's form. See
// context/feature-specs/phase-6/6.3-budget-and-significant-transaction-alerts.md, Preferences.
export function NotificationsForm({ initial }: { initial: NotificationPreferences }) {
  // What the last save stored; set only on success, and cleared after a few seconds.
  const [saved, setSaved] = useState<NotificationPreferences | null>(null);
  const { form, formError, pending, onSubmit } = useAuthForm(
    notificationPreferencesSchema,
    async (input) => {
      setSaved(null);
      const result = await updateNotificationPreferences(input);
      if ("error" in result) {
        return result;
      }
      setSaved(result.data);
      return undefined;
    },
    toInput(initial),
  );
  const { reset } = form;
  const showAmount = useWatch({ control: form.control, name: "significantAlerts" });

  // The form shows what was stored ("1,000" becomes "1000.00").
  useEffect(() => {
    if (!saved) {
      return;
    }
    reset(toInput(saved));
    const timer = setTimeout(() => setSaved(null), SAVED_FOR_MS);
    return () => clearTimeout(timer);
  }, [saved, reset]);

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-5">
      <FormAlert message={formError} />
      <AlertSwitch
        control={form.control}
        name="budgetAlerts"
        id="budget-alerts"
        label="Budget alerts"
        help={BUDGET_ALERTS_HELP}
      />
      <AlertSwitch
        control={form.control}
        name="significantAlerts"
        id="large-transactions"
        label="Large transactions"
        help={LARGE_TRANSACTIONS_HELP}
      />
      {showAmount ? (
        <MoneyFields
          form={form}
          idPrefix="large-transactions"
          currencySuffix={initial.currency}
          description={largeAmountHelp(initial.currency)}
        />
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="submit" disabled={pending} aria-disabled={pending} className={settingsPrimaryButtonClass}>
          {pending ? (
            <>
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Saving…
            </>
          ) : (
            "Save"
          )}
        </button>
        <p role="status" aria-live="polite" className="flex min-h-5 items-center gap-1.5 text-sm text-ink-muted">
          {saved && !pending ? (
            <>
              <Check className="size-4 text-success" aria-hidden="true" />
              Saved
            </>
          ) : null}
        </p>
      </div>
    </form>
  );
}
