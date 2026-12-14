"use client";

import { useState } from "react";
import { get, useWatch, type FieldError, type FieldValues, type Path, type UseFormReturn } from "react-hook-form";

import { FormField } from "@/components/auth/form-field";
import { authInputClass, selectClass } from "@/components/auth/styles";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  INTERVAL_COUNT_MAX,
  INTERVAL_COUNT_MIN,
  RECURRING_UNITS,
  type RecurringUnit,
  type RuleProgress,
} from "@/lib/recurring/schedule";
import { cn } from "@/lib/utils";
import { OCCURRENCE_LIMIT_MAX, wholeNumber } from "@/lib/validation/recurring";
import { isCalendarDate } from "@/lib/validation/transaction";

import {
  CUSTOM_UNITS,
  type CustomUnit,
  customUnitLabel,
  presetInterval,
  REPEAT_CHOICES,
  REPEAT_LABELS,
  type RepeatChoice,
  repeatChoiceFor,
  schedulePreview,
} from "./recurring-text";

// A rule's schedule fields (unit 4.1a), shared with unit 4.1b's Repeat option: Repeats (the four presets
// or Custom, which shows "Every [N] [days / weeks / months]"), Ends (Never, On a date, After N times), and a
// muted, polite preview of the next dates with the month-end hint and, with a limit, the last date. The
// form holds `unit`, `count`, `endsKind`, `endsOn` and `endsAfter`; the start comes from the form (Starts
// on, or the entry's Date in 4.1b). Field errors sit under each field. See
// context/feature-specs/phase-4/4.1a-recurring-rules.md, Where it shows.

interface ScheduleFormValues extends FieldValues {
  unit: RecurringUnit;
  count: string | number;
  endsKind: "never" | "on" | "after";
  endsOn?: string | null;
  endsAfter?: string | number | null;
}

const radioClass =
  "size-4 shrink-0 cursor-pointer accent-action focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:outline-none";

function errorOf(errors: unknown, name: string): string | undefined {
  return (get(errors, name) as FieldError | undefined)?.message;
}

export function ScheduleFields<T extends FieldValues, TOutput extends FieldValues>({
  form,
  idPrefix,
  namePrefix = "",
  startsOn,
  progress,
  today,
}: {
  // The rule form holds the fields at its top level; unit 4.1b's Repeat option holds them under `repeat`
  // (`namePrefix` "repeat.").
  form: UseFormReturn<T, unknown, TOutput>;
  namePrefix?: "" | `${string}.`;
  idPrefix: string;
  // The start date as typed (the preview waits for a real date).
  startsOn: string;
  // What the rule has added so far (none for a new rule).
  progress: Pick<RuleProgress, "postedCount" | "lastPostedOn">;
  // Today in the app's time zone (lib/recurring/today.ts).
  today: string;
}) {
  const { setValue, register, getValues } = form;
  const isSubmitted = form.formState.isSubmitted;
  const errors = form.formState.errors;
  const name = (field: keyof ScheduleFormValues & string) => `${namePrefix}${field}` as Path<T>;
  const unit = useWatch({ control: form.control, name: name("unit") }) as RecurringUnit;
  const rawCount = useWatch({ control: form.control, name: name("count") }) as unknown;
  const endsKind = useWatch({ control: form.control, name: name("endsKind") }) as ScheduleFormValues["endsKind"];
  const endsOn = (useWatch({ control: form.control, name: name("endsOn") }) as unknown) ?? "";
  const endsAfter = useWatch({ control: form.control, name: name("endsAfter") }) as unknown;
  const count = wholeNumber(rawCount);

  // Custom stays chosen while its values happen to match a preset (every 1 week), so the select doesn't
  // jump back while the user types.
  const [custom, setCustom] = useState(() => repeatChoiceFor(getValues(name("unit")), wholeNumber(getValues(name("count"))) ?? 0) === "custom");
  const choice: RepeatChoice = custom ? "custom" : repeatChoiceFor(unit, count ?? 0);

  function set(field: keyof ScheduleFormValues & string, value: unknown) {
    setValue(name(field), value as T[Path<T>], { shouldDirty: true, shouldValidate: isSubmitted });
  }

  function chooseRepeat(next: RepeatChoice) {
    if (next === "custom") {
      setCustom(true);
      // Custom offers days, weeks and months.
      if (unit === "year") {
        set("unit", "month");
      }
      return;
    }
    setCustom(false);
    const preset = presetInterval(next);
    set("unit", preset.unit);
    set("count", preset.count);
  }

  const countError = errorOf(errors, name("count"));
  const unitError = errorOf(errors, name("unit"));
  const endsOnError = errorOf(errors, name("endsOn"));
  const endsAfterError = errorOf(errors, name("endsAfter"));

  // The preview, once the schedule is complete and possible.
  const limit = endsKind === "after" ? wholeNumber(endsAfter) : null;
  const complete =
    isCalendarDate(startsOn) &&
    (RECURRING_UNITS as readonly string[]).includes(unit) &&
    count !== null &&
    count >= INTERVAL_COUNT_MIN &&
    count <= INTERVAL_COUNT_MAX &&
    (unit !== "year" || count === 1) &&
    (endsKind !== "on" || (typeof endsOn === "string" && isCalendarDate(endsOn) && endsOn >= startsOn)) &&
    (endsKind !== "after" || (limit !== null && limit >= 1 && limit <= OCCURRENCE_LIMIT_MAX && limit >= progress.postedCount));
  const preview = complete
    ? schedulePreview(
        { unit, count, startsOn, endsOn: endsKind === "on" ? (endsOn as string) : null },
        { occurrenceLimit: limit, postedCount: progress.postedCount, lastPostedOn: progress.lastPostedOn },
        today,
      )
    : null;

  const countId = `${idPrefix}-count`;
  const customUnitId = `${idPrefix}-custom-unit`;
  const customErrorId = countError || unitError ? `${idPrefix}-custom-error` : undefined;

  return (
    <div className="flex flex-col gap-5">
      <FormField id={`${idPrefix}-repeats`} label="Repeats">
        {(control) => (
          <NativeSelect
            {...control}
            value={choice}
            onChange={(event) => chooseRepeat(event.target.value as RepeatChoice)}
            className={cn(selectClass, "sm:w-72")}
          >
            {REPEAT_CHOICES.map((item) => (
              <NativeSelectOption key={item} value={item}>
                {REPEAT_LABELS[item]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </FormField>
      {choice === "custom" ? (
        <fieldset className="flex flex-col gap-2" aria-describedby={customErrorId}>
          <legend className="mb-2 text-sm font-medium text-ink">Custom repeat</legend>
          <div className="flex items-center gap-3">
            <span className="text-sm text-ink" aria-hidden="true">
              Every
            </span>
            <label htmlFor={countId} className="sr-only">
              Every how many
            </label>
            <Input
              id={countId}
              {...register(name("count"))}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={2}
              aria-invalid={Boolean(countError)}
              className={cn(authInputClass, "w-20 text-center tabular-nums")}
            />
            <label htmlFor={customUnitId} className="sr-only">
              Days, weeks or months
            </label>
            <NativeSelect
              id={customUnitId}
              value={unit === "year" ? "month" : unit}
              onChange={(event) => set("unit", event.target.value as CustomUnit)}
              aria-invalid={Boolean(unitError)}
              className={cn(selectClass, "w-36")}
            >
              {CUSTOM_UNITS.map((item) => (
                <NativeSelectOption key={item} value={item}>
                  {customUnitLabel(item, count)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {countError || unitError ? (
            <p id={customErrorId} className="text-sm text-error">
              {countError ?? unitError}
            </p>
          ) : null}
        </fieldset>
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">Ends</legend>
        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink sm:min-h-9">
            <input {...register(name("endsKind"))} type="radio" value="never" className={radioClass} />
            Never
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink sm:min-h-9">
              <input {...register(name("endsKind"))} type="radio" value="on" className={radioClass} />
              On a date
            </label>
            {endsKind === "on" ? (
              <>
                <label htmlFor={`${idPrefix}-ends-on`} className="sr-only">
                  End date
                </label>
                <Input
                  id={`${idPrefix}-ends-on`}
                  {...register(name("endsOn"))}
                  type="date"
                  min={isCalendarDate(startsOn) ? startsOn : undefined}
                  max="2099-12-31"
                  aria-invalid={Boolean(endsOnError)}
                  aria-describedby={endsOnError ? `${idPrefix}-ends-on-error` : undefined}
                  className={cn(authInputClass, "w-full tabular-nums sm:w-56")}
                />
              </>
            ) : null}
          </div>
          {endsKind === "on" && endsOnError ? (
            <p id={`${idPrefix}-ends-on-error`} className="text-sm text-error">
              {endsOnError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink sm:min-h-9">
              <input {...register(name("endsKind"))} type="radio" value="after" className={radioClass} />
              After
            </label>
            {endsKind === "after" ? (
              <span className="flex items-center gap-3">
                <label htmlFor={`${idPrefix}-ends-after`} className="sr-only">
                  Number of times
                </label>
                <Input
                  id={`${idPrefix}-ends-after`}
                  {...register(name("endsAfter"))}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={3}
                  aria-invalid={Boolean(endsAfterError)}
                  aria-describedby={endsAfterError ? `${idPrefix}-ends-after-error` : undefined}
                  className={cn(authInputClass, "w-20 text-center tabular-nums")}
                />
                <span className="text-sm text-ink" aria-hidden="true">
                  times
                </span>
              </span>
            ) : null}
          </div>
          {endsKind === "after" && endsAfterError ? (
            <p id={`${idPrefix}-ends-after-error`} className="text-sm text-error">
              {endsAfterError}
            </p>
          ) : null}
        </div>
      </fieldset>
      {/* One polite region for the whole preview (not one per line), so a change is announced once. */}
      <div aria-live="polite" className="flex min-h-5 flex-col gap-1 text-xs text-ink-muted">
        {preview ? (
          <>
            <p className="tabular-nums">{preview.next}</p>
            {preview.hints.map((hint) => (
              <p key={hint}>{hint}</p>
            ))}
          </>
        ) : null}
      </div>
    </div>
  );
}
