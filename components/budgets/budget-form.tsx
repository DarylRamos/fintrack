"use client";

import { LoaderCircle } from "lucide-react";
import { Controller, useWatch } from "react-hook-form";

import { createBudget, updateBudget } from "@/app/(app)/budgets/actions";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass, selectClass } from "@/components/auth/styles";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { MoneyFields } from "@/components/money/money-fields";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";
import { budgetSchema, type BudgetInput } from "@/lib/validation/budget";

import { ALERT_LEVEL_HELP, limitHelp, REPEAT_LABEL, repeatHelp } from "./budget-text";

// A budget's form (unit 6.1), in the Add and Edit dialogs: Category (the expense categories without a budget this
// month; fixed once added, so Edit shows it as text, unit 6.5), Monthly limit (the Amount field alone, in the preferred currency, Question C's
// Alternative: the code shows inside the field and there is no Currency select) and Alert level (a whole percent,
// 80 by default) and Repeat every month (unit 6.5: whether the limit carries into later months). Checked on submit and then as the user types, as every form. On success it hands over to
// `onSaved` (the page closes the dialog and refreshes). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.

export interface BudgetCategoryOption {
  id: string;
  name: string;
}

type BudgetFormProps = {
  // "December 2026", for the toggle's helper.
  monthLabel: string;
  currency: CurrencyCode;
  initial: BudgetInput;
  onSaved: (id: string) => void;
  onCancel: () => void;
} & (
  | {
      mode: "new";
      // Already in the form's order (alphabetical, Other last).
      categories: readonly BudgetCategoryOption[];
    }
  | { mode: "edit"; id: string; categoryName: string }
);

const buttonWidth = "w-full sm:w-auto";

export function BudgetForm(props: BudgetFormProps) {
  const isNew = props.mode === "new";
  // The Edit dialog's fields get their own IDs (the list's Add form can be in the document, on a kept page).
  const idPrefix = isNew ? "budget" : "edit-budget";
  const { form, formError, pending, onSubmit } = useAuthForm(
    budgetSchema,
    async (input) => {
      const result = props.mode === "new" ? await createBudget(input) : await updateBudget(props.id, input);
      if ("error" in result) {
        return result;
      }
      props.onSaved(result.data.id);
      return undefined;
    },
    props.initial,
  );
  const { errors, isDirty } = form.formState;
  const unchanged = !isNew && !isDirty;
  const repeats = useWatch({ control: form.control, name: "repeats" });
  const repeatId = `${idPrefix}-repeats`;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      {props.mode === "new" ? (
        <FormField id={`${idPrefix}-category`} label="Category" error={errors.categoryId?.message}>
          {(control) => (
            <NativeSelect {...control} {...form.register("categoryId")} className={cn(selectClass, "sm:w-72")}>
              <NativeSelectOption value="" disabled>
                Choose a category
              </NativeSelectOption>
              {props.categories.map((category) => (
                <NativeSelectOption key={category.id} value={category.id}>
                  {category.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
      ) : (
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium text-ink">Category</p>
          <p className="text-ink">{props.categoryName}</p>
        </div>
      )}
      <MoneyFields
        form={form}
        idPrefix={idPrefix}
        currencySuffix={props.currency}
        label="Monthly limit"
        description={limitHelp(props.currency)}
      />
      <FormField
        id={`${idPrefix}-alert-percent`}
        label="Alert level"
        description={ALERT_LEVEL_HELP}
        error={errors.alertPercent?.message}
      >
        {(control) => (
          <div className="flex items-center gap-2">
            <Input
              {...control}
              {...form.register("alertPercent")}
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              step={1}
              className={cn(authInputClass, "w-20 tabular-nums")}
            />
            <span className="text-sm text-ink-muted" aria-hidden="true">
              %
            </span>
          </div>
        )}
      </FormField>
      <div className="flex min-h-11 items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor={repeatId} className="cursor-pointer text-sm font-medium text-ink">
            {REPEAT_LABEL}
          </Label>
          <p id={`${repeatId}-help`} className="text-xs text-ink-muted">
            {repeatHelp(repeats, props.monthLabel)}
          </p>
        </div>
        <Controller
          control={form.control}
          name="repeats"
          render={({ field }) => (
            <Switch
              id={repeatId}
              ref={field.ref}
              checked={field.value}
              onCheckedChange={field.onChange}
              onBlur={field.onBlur}
              aria-describedby={`${repeatId}-help`}
              // A 44px target and an off track dark enough to see, as the notification switches.
              className="mt-0.5 cursor-pointer after:-inset-y-3.5 data-unchecked:bg-ink-muted dark:data-unchecked:bg-ink-muted"
            />
          )}
        />
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" disabled={pending} onClick={props.onCancel} className={cn(settingsOutlineButtonClass, buttonWidth)}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={pending || unchanged}
          aria-disabled={pending || unchanged}
          className={cn(settingsPrimaryButtonClass, buttonWidth)}
        >
          {pending ? (
            <>
              <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              Saving…
            </>
          ) : isNew ? (
            "Add budget"
          ) : (
            "Save changes"
          )}
        </button>
      </div>
    </form>
  );
}
