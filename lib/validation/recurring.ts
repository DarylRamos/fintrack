import { z } from "zod";

import { parseAmountInput } from "@/lib/money/amount";
import { INTERVAL_COUNT_MAX, INTERVAL_COUNT_MIN, RECURRING_UNITS } from "@/lib/recurring/schedule";
import { todayInAppZone } from "@/lib/recurring/today";
import { amountMessage, currencySchema, moneyShape, withCanonicalAmount } from "@/lib/validation/money";
import {
  accountIdFieldSchema,
  amountCheckWhen,
  categoryIdSchema,
  checkAmount,
  descriptionSchema,
  isCalendarDate,
  latestTransactionDate,
  transactionShape,
  transactionTypeSchema,
} from "@/lib/validation/transaction";

// A recurring rule's fields (unit 4.1a), shared by the rule's form (browser) and its actions (server):
// a transaction's fields (type, amount in the account's currency, account, category, description, reusing
// the transaction schemas) plus its schedule: the start, how often it repeats and when it ends. Holds no
// secrets. The schedule fields (`scheduleShape`, `checkSchedule`) are shared with unit 4.1b's Repeat
// option. See context/feature-specs/phase-4/4.1a-recurring-rules.md, What a rule holds.
//
// The forms send the parsed values, so every schema here accepts its own output (code-standards.md): the
// keys are the same before and after, and the counts arrive as text from the inputs or as numbers from an
// earlier parse.

// How a rule ends (Question C).
export const ENDS_KINDS = ["never", "on", "after"] as const;
export type EndsKind = (typeof ENDS_KINDS)[number];

export const OCCURRENCE_LIMIT_MIN = 1;
export const OCCURRENCE_LIMIT_MAX = 999;

// An end date must come before this (a typo guard).
export const ENDS_ON_BEFORE = "2100-01-01";

// Rules per user, paused and ended ones included.
export const RULES_MAX = 50;

export const COUNT_MESSAGE = `Enter a whole number from ${INTERVAL_COUNT_MIN} to ${INTERVAL_COUNT_MAX}.`;
export const YEARLY_COUNT_MESSAGE = "Choose Every year, or a custom number of days, weeks or months.";
export const LIMIT_MESSAGE = `Enter a whole number from ${OCCURRENCE_LIMIT_MIN} to ${OCCURRENCE_LIMIT_MAX}.`;
export const START_DATE_MESSAGE = "Enter a date.";
export const START_FROM_TODAY_MESSAGE = "Choose today or a later date.";
export const START_TOO_LATE_MESSAGE = "Enter a date no more than a year ahead.";
export const END_DATE_MESSAGE = "Enter an end date.";
export const END_BEFORE_START_MESSAGE = "Choose a date on or after the start.";
export const END_TOO_LATE_MESSAGE = "Enter a date before 2100.";

// A whole number from text ("12", " 12 ") or a number; null for anything else ("", "1.5", "12a").
export function wholeNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? value : null;
  }
  if (typeof value === "string" && /^\s*\d{1,6}\s*$/.test(value)) {
    return Number(value.trim());
  }
  return null;
}

const countSchema = z
  .union([z.number(), z.string()], { error: COUNT_MESSAGE })
  .transform(wholeNumber)
  .refine((value) => value !== null && value >= INTERVAL_COUNT_MIN && value <= INTERVAL_COUNT_MAX, {
    message: COUNT_MESSAGE,
  })
  .transform((value) => value as number);

// The end date and limit are read only for their own kind; the other is set to null.
const optionalText = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => (value ?? "").trim());

const optionalCount = z.union([z.number(), z.string(), z.null()]).optional();

// The schedule's own fields, without the start (the rule's form has a Starts on field; 4.1b's Repeat
// option uses the entry's date).
export const scheduleShape = {
  unit: z.enum(RECURRING_UNITS, { error: "Choose how often it repeats." }),
  count: countSchema,
  endsKind: z.enum(ENDS_KINDS, { error: "Choose when it ends." }),
  endsOn: optionalText,
  endsAfter: optionalCount,
};

interface ScheduleFields {
  unit?: unknown;
  count?: unknown;
  endsKind?: unknown;
  endsOn?: unknown;
  endsAfter?: unknown;
}

// The checks that span fields, given the start date: a yearly rule repeats every year (Custom offers
// days, weeks and months), and the chosen end is complete and possible. Runs even while other fields
// fail, so one submit shows every problem.
// `path` places the issues under a parent key (unit 4.1b's `repeat`).
export function checkSchedule(
  value: ScheduleFields,
  startsOn: string | null,
  ctx: z.RefinementCtx,
  path: readonly string[] = [],
): void {
  const at = (field: string) => [...path, field];
  if (value.unit === "year" && typeof value.count === "number" && value.count !== 1) {
    ctx.addIssue({ code: "custom", path: at("count"), message: YEARLY_COUNT_MESSAGE });
  }
  if (value.endsKind === "on") {
    const endsOn = typeof value.endsOn === "string" ? value.endsOn : "";
    if (!isCalendarDate(endsOn)) {
      ctx.addIssue({ code: "custom", path: at("endsOn"), message: END_DATE_MESSAGE });
    } else if (startsOn !== null && endsOn < startsOn) {
      ctx.addIssue({ code: "custom", path: at("endsOn"), message: END_BEFORE_START_MESSAGE });
    } else if (endsOn >= ENDS_ON_BEFORE) {
      ctx.addIssue({ code: "custom", path: at("endsOn"), message: END_TOO_LATE_MESSAGE });
    }
  }
  if (value.endsKind === "after") {
    const limit = wholeNumber(value.endsAfter);
    if (limit === null || limit < OCCURRENCE_LIMIT_MIN || limit > OCCURRENCE_LIMIT_MAX) {
      ctx.addIssue({ code: "custom", path: at("endsAfter"), message: LIMIT_MESSAGE });
    }
  }
}

// Keeps only the chosen end: the date for "on", the number for "after", null otherwise.
export function normalizeEnds<T extends { endsKind: EndsKind; endsOn: string; endsAfter?: unknown }>(
  value: T,
): Omit<T, "endsOn" | "endsAfter"> & { endsOn: string | null; endsAfter: number | null } {
  return {
    ...value,
    endsOn: value.endsKind === "on" ? value.endsOn : null,
    endsAfter: value.endsKind === "after" ? wholeNumber(value.endsAfter) : null,
  };
}

// How early the start may be: today or later (a new rule, Question E); today or later unless it is the
// saved start (an edit keeps an older rule's start); or any real date (the update action, whose data
// layer compares with the saved start inside its database transaction).
export type StartRule = "from-today" | { saved: string } | "any";

function startsOnSchema(rule: StartRule) {
  return z
    .string({ error: START_DATE_MESSAGE })
    .trim()
    .refine(isCalendarDate, { message: START_DATE_MESSAGE })
    .refine(
      (value) => {
        if (!isCalendarDate(value) || rule === "any") {
          return true;
        }
        if (rule !== "from-today" && value === rule.saved) {
          return true;
        }
        return value >= todayInAppZone();
      },
      { message: START_FROM_TODAY_MESSAGE },
    )
    .refine((value) => !isCalendarDate(value) || value <= latestTransactionDate(todayInAppZone()), {
      message: START_TOO_LATE_MESSAGE,
    });
}

interface MoneyFields {
  amount?: unknown;
  currency?: unknown;
}

export function makeRuleSchema(startRule: StartRule) {
  return z
    .object({
      type: transactionTypeSchema,
      ...moneyShape,
      accountId: accountIdFieldSchema,
      categoryId: categoryIdSchema,
      description: descriptionSchema,
      startsOn: startsOnSchema(startRule),
      ...scheduleShape,
    })
    .superRefine(
      (value, ctx) => {
        const parsed = parseAmountInput(value.amount, value.currency);
        if (!parsed.ok) {
          ctx.addIssue({ code: "custom", path: ["amount"], message: amountMessage(parsed.reason, value.currency) });
        }
      },
      {
        // As the transaction schema: the amount is checked whenever the currency is valid.
        when: ({ value }) => {
          const fields = value as MoneyFields | null;
          return typeof fields?.amount === "string" && currencySchema.safeParse(fields.currency).success;
        },
      },
    )
    .superRefine(
      (value, ctx) => {
        const startsOn = typeof value.startsOn === "string" && isCalendarDate(value.startsOn) ? value.startsOn : null;
        checkSchedule(value, startsOn, ctx);
      },
      { when: ({ value }) => typeof value === "object" && value !== null },
    )
    .transform(withCanonicalAmount)
    .transform(normalizeEnds);
}

// A new rule: the start is today or later.
export const newRuleSchema = makeRuleSchema("from-today");

// The update action: any real start; the data layer refuses a changed start before today.
export const ruleUpdateSchema = makeRuleSchema("any");

export type RuleInput = z.input<typeof newRuleSchema>;
export type RuleValues = z.output<typeof newRuleSchema>;

// A rule's ID, checked before any query.
export const ruleIdSchema = z.uuid();

// Unit 4.1b: the Add transaction form's Repeat option (Question G). `repeat` is null (or left out) for a
// plain entry, which then parses exactly as `transactionSchema`; otherwise it holds the schedule fields,
// and the entry's Date is the rule's start. With Repeat, the Date is today or later in the app's zone
// (Question E), and "after N times" counts this entry, so it needs at least 2. The Edit form and
// `updateTransaction` keep `transactionSchema`, which drops `repeat`. See
// context/feature-specs/phase-4/4.1b-repeat-option-account-rules.md, Repeat in the Add transaction dialog.

export const REPEAT_FROM_TODAY_MESSAGE = "A repeating entry starts today or later.";
export const REPEAT_LIMIT_MESSAGE = "This entry is the first; choose at least 2.";

// The schedule a new Repeat starts with: every month, no end.
export const DEFAULT_REPEAT = { unit: "month", count: 1, endsKind: "never", endsOn: "", endsAfter: "" } as const;

const repeatSchema = z
  .union([z.null(), z.object(scheduleShape)], { error: "Choose how often it repeats." })
  .optional()
  .transform((value) => value ?? null);

export const newTransactionSchema = z
  .object({ ...transactionShape, repeat: repeatSchema })
  .superRefine(checkAmount, amountCheckWhen)
  .superRefine(
    (value, ctx) => {
      const repeat = value.repeat as ScheduleFields | null | undefined;
      if (repeat === null || repeat === undefined || typeof repeat !== "object") {
        return;
      }
      const occurredOn = typeof value.occurredOn === "string" && isCalendarDate(value.occurredOn) ? value.occurredOn : null;
      checkSchedule(repeat, occurredOn, ctx, ["repeat"]);
      if (occurredOn !== null && occurredOn < todayInAppZone()) {
        ctx.addIssue({ code: "custom", path: ["occurredOn"], message: REPEAT_FROM_TODAY_MESSAGE });
      }
      const limit = repeat.endsKind === "after" ? wholeNumber(repeat.endsAfter) : null;
      if (limit === OCCURRENCE_LIMIT_MIN) {
        ctx.addIssue({ code: "custom", path: ["repeat", "endsAfter"], message: REPEAT_LIMIT_MESSAGE });
      }
    },
    { when: ({ value }) => typeof value === "object" && value !== null },
  )
  .transform(withCanonicalAmount)
  .transform((value) => ({ ...value, repeat: value.repeat === null ? null : normalizeEnds(value.repeat) }));

export type NewTransactionInput = z.input<typeof newTransactionSchema>;
export type NewTransactionValues = z.output<typeof newTransactionSchema>;
export type RepeatValues = NonNullable<NewTransactionValues["repeat"]>;
