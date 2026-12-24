"use client";

import { LoaderCircle } from "lucide-react";

import { createBudget, updateBudget } from "@/app/(app)/budgets/actions";
import { FormAlert } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { authInputClass, selectClass } from "@/components/auth/styles";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { MoneyFields } from "@/components/money/money-fields";
import { settingsOutlineButtonClass, settingsPrimaryButtonClass } from "@/components/settings/styles";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { CurrencyCode } from "@/lib/money/currencies";
import { cn } from "@/lib/utils";
import { budgetSchema, type BudgetInput } from "@/lib/validation/budget";

import { ALERT_LEVEL_HELP, limitHelp } from "./budget-text";

// A budget's form (unit 6.1), in the Add and Edit dialogs: Category (the expense categories without a budget,
// plus an edited budget's own), Monthly limit (the Amount field alone, in the preferred currency, Question C's
// Alternative: the code shows inside the field and there is no Currency select) and Alert level (a whole percent,
// 80 by default). Checked on submit and then as the user types, as every form. On success it hands over to
// `onSaved` (the page closes the dialog and refreshes). See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Where it shows.

export interface BudgetCategoryOption {
  id: string;
  name: string;
}

type BudgetFormProps = {
  // Already in the form's order (alphabetical, Other last).
  categories: readonly BudgetCategoryOption[];
  currency: CurrencyCode;
  initial: BudgetInput;
  onSaved: (id: string) => void;
  onCancel: () => void;
} & ({ mode: "new" } | { mode: "edit"; id: string });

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

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <FormAlert message={formError} />
      <FormField id={`${idPrefix}-category`} label="Category" error={errors.categoryId?.message}>
        {(control) => (
          <NativeSelect {...control} {...form.register("categoryId")} className={cn(selectClass, "sm:w-72")}>
            {isNew ? (
              <NativeSelectOption value="" disabled>
                Choose a category
              </NativeSelectOption>
            ) : null}
            {props.categories.map((category) => (
              <NativeSelectOption key={category.id} value={category.id}>
                {category.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </FormField>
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
