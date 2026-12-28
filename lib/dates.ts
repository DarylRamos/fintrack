// Calendar dates (YYYY-MM-DD) for display. A calendar date has no time zone, so it is formatted as
// that day in UTC and never shifts. "27 Nov 2026", the format the Settings page uses. Shared by server
// and browser; no secrets.

import { APP_TIME_ZONE } from "@/lib/recurring/today";

const calendarDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatCalendarDate(isoDate: string): string {
  return calendarDateFormat.format(new Date(`${isoDate}T00:00:00.000Z`));
}

const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: APP_TIME_ZONE,
});

// A moment (an ISO timestamp) in the app's time zone: "26 Dec 2026, 14:05" (unit 6.2).
export function formatDateTime(isoTimestamp: string): string {
  return dateTimeFormat.format(new Date(isoTimestamp));
}
