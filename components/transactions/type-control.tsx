"use client";

import type { UseFormRegisterReturn } from "react-hook-form";

import { TRANSACTION_TYPES } from "@/lib/validation/transaction";
import { cn } from "@/lib/utils";

import { TYPE_LABELS } from "./amount-text";

// Expense or Income, as a segmented control (unit 2.2): native radio inputs in a fieldset, so arrow keys
// move between them and it works before JavaScript loads. The chosen option takes the action colours
// (near-black, or near-white in dark mode, where slate is too close to the track); the word carries the
// meaning. See ui-context.md, Transactions.
//
// Two ways to use it:
// - registered with a form (`registration`): the transaction form's own Type, Expense and Income (the
//   Edit dialog, owner's answer A2);
// - controlled (`value` and `onValueChange`): the Add transaction dialog's three tabs, Expense, Income
//   and Transfer (unit 2.5, Question A), which switch between the transaction and transfer forms.
// `idPrefix` keeps its IDs apart from another form's (see the Category field).

export const ENTRY_TYPES = ["expense", "income", "transfer"] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

const ENTRY_LABELS: Record<EntryType, string> = { ...TYPE_LABELS, transfer: "Transfer" };

const trackClass = "grid h-11 w-full gap-1 rounded-md bg-fill p-1";
const optionClass =
  "flex w-full items-center justify-center rounded-sm text-sm font-medium text-ink transition-colors duration-200 group-hover:bg-surface peer-checked:bg-action peer-checked:text-on-action peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-fill motion-reduce:transition-none";

type TypeControlProps = {
  error?: string;
  idPrefix?: string;
} & (
  | { registration: UseFormRegisterReturn; value?: undefined; onValueChange?: undefined }
  | { registration?: undefined; value: EntryType; onValueChange: (value: EntryType) => void }
);

export function TypeControl(props: TypeControlProps) {
  const { error, idPrefix = "transaction" } = props;
  const errorId = error ? `${idPrefix}-type-error` : undefined;
  const options: readonly EntryType[] = props.registration ? TRANSACTION_TYPES : ENTRY_TYPES;
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={errorId}>
      <legend className="mb-2 text-sm font-medium text-ink">Type</legend>
      <div className={cn(trackClass, options.length === 3 ? "grid-cols-3 sm:w-80" : "grid-cols-2 sm:w-64")}>
        {options.map((type) => (
          <label key={type} className="group relative flex cursor-pointer">
            {props.registration ? (
              <input {...props.registration} type="radio" value={type} className="peer sr-only" />
            ) : (
              <input
                type="radio"
                name={`${idPrefix}-entry-type`}
                value={type}
                checked={props.value === type}
                onChange={() => props.onValueChange(type)}
                className="peer sr-only"
              />
            )}
            <span className={optionClass}>{ENTRY_LABELS[type]}</span>
          </label>
        ))}
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-error">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
