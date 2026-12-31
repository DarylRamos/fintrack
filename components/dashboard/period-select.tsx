"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { selectClass } from "@/components/auth/styles";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DASHBOARD_PATH, type PeriodOption } from "@/lib/dashboard/period";
import { cn } from "@/lib/utils";

// The dashboard's dropdowns (unit 5.1, revision 1, layout change 2026-12-18): under the Month tab a month
// dropdown and a year dropdown; under the Year tab a year dropdown. Picking an option goes straight to that
// period's address; nothing is fetched in the browser, the server renders the new period. Without JavaScript
// each is a plain GET form with a Show button, so it still works (the month pair sends ?m=11&y=2026). shadcn's
// NativeSelect, as every select in the app (phones use their own picker), styled with the shared selectClass:
// 44px on phones, 36px from `sm`. See context/feature-specs/phase-5/5.1-dashboard-summary-metrics.md.

// Smaller than the tabs from `sm` (owner's request, 2026-12-18): 32px tall, `text-xs`. Phones keep the 44px
// touch target.
const compactClass =
  "sm:[&>select]:h-8 sm:[&>select]:pr-8 sm:[&>select]:pl-2.5 sm:[&>select]:text-xs sm:[&>svg]:right-2.5";

function usePeriodNavigation() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return { pending, go: (href: string) => startTransition(() => router.push(href)) };
}

function Select({
  id,
  name,
  label,
  options,
  value,
  pending,
  onPick,
  className,
}: {
  id: string;
  name: string;
  label: string;
  options: readonly PeriodOption[];
  value: string;
  pending: boolean;
  onPick: (next: string) => void;
  className: string;
}) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <NativeSelect
        id={id}
        name={name}
        // Uncontrolled, so the choice stays shown while the new period loads; the key resets it after.
        key={value}
        defaultValue={value}
        onChange={(event) => onPick(event.target.value)}
        aria-busy={pending || undefined}
        className={cn(selectClass, compactClass, className)}
      >
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </>
  );
}

function ShowButton() {
  return (
    <noscript>
      <button
        type="submit"
        className="h-11 shrink-0 cursor-pointer rounded-md bg-fill px-4 text-sm font-medium text-ink sm:h-8 sm:px-3 sm:text-xs"
      >
        Show
      </button>
    </noscript>
  );
}

export interface YearSelectProps {
  options: readonly PeriodOption[];
  // "2026".
  value: string;
}

// The Year tab's dropdown.
export function YearSelect({ options, value }: YearSelectProps) {
  const { pending, go } = usePeriodNavigation();
  return (
    <form method="get" action={DASHBOARD_PATH} className="flex w-full items-center gap-2 sm:w-auto">
      <Select
        id="dashboard-year"
        name="year"
        label="Year"
        options={options}
        value={value}
        pending={pending}
        onPick={(next) => go(`${DASHBOARD_PATH}?year=${encodeURIComponent(next)}`)}
        className="sm:w-24"
      />
      <ShowButton />
    </form>
  );
}

export interface MonthYearSelectProps {
  // The month dropdown's options for the shown year ("01" to "12"), and the years.
  monthOptions: readonly PeriodOption[];
  yearOptions: readonly PeriodOption[];
  // The shown month, "2026-11".
  value: string;
  // The months that can be picked ("YYYY-MM"): a new year keeps the month, moved into this range.
  first: string;
  last: string;
  // The page it belongs to: the dashboard, or the Budgets page (unit 6.5).
  path?: string;
  idPrefix?: string;
}

// The Month tab's two dropdowns. This month keeps the short address, plain /dashboard.
export function MonthYearSelect({
  monthOptions,
  yearOptions,
  value,
  first,
  last,
  path = DASHBOARD_PATH,
  idPrefix = "dashboard",
}: MonthYearSelectProps) {
  const { pending, go } = usePeriodNavigation();
  const year = value.slice(0, 4);
  const month = value.slice(5, 7);

  function show(next: string) {
    const clamped = next < first ? first : next > last ? last : next;
    go(clamped === last ? path : `${path}?month=${clamped}`);
  }

  return (
    <form method="get" action={path} className="grid w-full grid-cols-2 items-center gap-2 sm:flex sm:w-auto">
      <Select
        id={`${idPrefix}-month`}
        name="m"
        label="Month"
        options={monthOptions}
        value={month}
        pending={pending}
        onPick={(next) => show(`${year}-${next}`)}
        className="sm:w-32"
      />
      <Select
        id={`${idPrefix}-month-year`}
        name="y"
        label="Year"
        options={yearOptions}
        value={year}
        pending={pending}
        onPick={(next) => show(`${next}-${month}`)}
        className="sm:w-24"
      />
      <ShowButton />
    </form>
  );
}
