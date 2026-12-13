// The history's Date presets (unit 2.6, Question D), worked out from a YYYY-MM-DD "today" (the browser's
// own day, unit 2.2's rule) into plain From and To dates for the address. Pure. See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, The address.

export const DATE_PRESETS = [
  "all",
  "this-month",
  "last-month",
  "last-3-months",
  "this-year",
  "last-year",
  "custom",
] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];

export const DATE_PRESET_LABELS: Readonly<Record<DatePreset, string>> = {
  all: "All dates",
  "this-month": "This month",
  "last-month": "Last month",
  "last-3-months": "Last 3 months",
  "this-year": "This year",
  "last-year": "Last year",
  custom: "Custom range",
};

export interface DateRange {
  from: string | null;
  to: string | null;
}

// Date.UTC rolls months over (month -1 is the previous December; day 0 is the previous month's last day).
function isoDate(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

// Every preset's range but Custom range, which keeps whatever From and To hold.
export function datePresets(today: string): Readonly<Record<Exclude<DatePreset, "custom">, DateRange>> {
  const [year, month] = today.split("-").map(Number);
  const monthIndex = month - 1;
  return {
    all: { from: null, to: null },
    "this-month": { from: isoDate(year, monthIndex, 1), to: today },
    "last-month": { from: isoDate(year, monthIndex - 1, 1), to: isoDate(year, monthIndex, 0) },
    "last-3-months": { from: isoDate(year, monthIndex - 2, 1), to: today },
    "this-year": { from: isoDate(year, 0, 1), to: today },
    "last-year": { from: isoDate(year - 1, 0, 1), to: isoDate(year - 1, 11, 31) },
  };
}

// The preset whose range is exactly From and To, or Custom range.
export function matchPreset(from: string | null, to: string | null, today: string): DatePreset {
  const presets = datePresets(today);
  for (const preset of DATE_PRESETS) {
    if (preset !== "custom" && presets[preset].from === from && presets[preset].to === to) {
      return preset;
    }
  }
  return "custom";
}
