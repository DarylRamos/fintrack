// "Today" for recurring rules and their daily job (unit 4.1a, Question D): one app time zone,
// Asia/Singapore (the owner's, with no daylight saving time), until Phase 14's regional settings. The
// server's clock is UTC on Vercel, so without it a rule made between 00:00 and 08:00 in Singapore would
// count as made "yesterday". Pure; shared by the browser and the server. See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, "Today".

export const APP_TIME_ZONE = "Asia/Singapore";

const appDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// The calendar date (YYYY-MM-DD) in the app's time zone at `now`.
export function todayInAppZone(now: Date = new Date()): string {
  const values: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const part of appDateFormat.formatToParts(now)) {
    values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day}`;
}
