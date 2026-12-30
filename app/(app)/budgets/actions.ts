"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { type ActionError, type ActionResult, failure, type FieldErrors, logActionError } from "@/lib/actions/result";
import { getSignedInUser } from "@/lib/auth/session";
import { thisMonth } from "@/lib/budgets/usage";
import * as budgets from "@/lib/db/budgets";
import {
  BUDGET_CATEGORY_MESSAGE,
  BUDGET_TAKEN_MESSAGE,
  budgetIdSchema,
  budgetSchema,
} from "@/lib/validation/budget";

// Adding, changing and deleting the user's budgets (unit 6.1). Each is a public endpoint: a session that
// finished 2FA first (invariant 6), then Zod, then the data layer with the session's user ID (never one from
// input). Adding and editing happen in dialogs, so they return the budget's ID and the page refreshes itself;
// deleting redirects to the Budgets page with a short-lived `done` value (`redirect` runs outside every `try`).
// Each applies from this month on, in the app's time zone, never from input (unit 6.5).
// Never logs amounts, names or IDs. See context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md.

export type BudgetErrorCode =
  | "NOT_SIGNED_IN"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "CURRENCY_CHANGED"
  | "SAVE_FAILED"
  | "DELETE_FAILED";

const MESSAGES: Record<BudgetErrorCode, string> = {
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  INVALID_INPUT: "Check the highlighted fields.",
  NOT_FOUND: "This budget no longer exists.",
  CURRENCY_CHANGED: "Your preferred currency changed. Reload the page and try again.",
  SAVE_FAILED: "Couldn't save this budget. Try again.",
  DELETE_FAILED: "Couldn't delete this budget. Try again.",
};

export type SaveBudgetResult = ActionResult<{ id: string }, BudgetErrorCode>;

function budgetFailure(code: BudgetErrorCode, fieldErrors?: FieldErrors): ActionError<BudgetErrorCode> {
  return failure(code, MESSAGES[code], fieldErrors);
}

function refusal(refused: budgets.BudgetRefused): ActionError<BudgetErrorCode> {
  switch (refused.error) {
    case "category":
      return budgetFailure("INVALID_INPUT", { categoryId: [BUDGET_CATEGORY_MESSAGE] });
    case "taken":
      return budgetFailure("INVALID_INPUT", { categoryId: [BUDGET_TAKEN_MESSAGE] });
    case "currency":
      return budgetFailure("CURRENCY_CHANGED");
  }
}

export async function createBudget(input: unknown): Promise<SaveBudgetResult> {
  const user = await getSignedInUser();
  if (!user) {
    return budgetFailure("NOT_SIGNED_IN");
  }
  const parsed = budgetSchema.safeParse(input);
  if (!parsed.success) {
    return budgetFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  let created: Awaited<ReturnType<typeof budgets.createBudget>>;
  try {
    created = await budgets.createBudget(user.userId, parsed.data, thisMonth(new Date()));
  } catch (error) {
    logActionError("budgets", "createBudget", error);
    return budgetFailure("SAVE_FAILED");
  }
  if ("error" in created) {
    return refusal(created);
  }
  return { data: { id: created.id } };
}

export async function updateBudget(id: unknown, input: unknown): Promise<SaveBudgetResult> {
  const user = await getSignedInUser();
  if (!user) {
    return budgetFailure("NOT_SIGNED_IN");
  }
  const parsedId = budgetIdSchema.safeParse(id);
  if (!parsedId.success) {
    return budgetFailure("NOT_FOUND");
  }
  const parsed = budgetSchema.safeParse(input);
  if (!parsed.success) {
    return budgetFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  let updated: Awaited<ReturnType<typeof budgets.updateBudget>>;
  try {
    updated = await budgets.updateBudget(user.userId, parsedId.data, parsed.data, thisMonth(new Date()));
  } catch (error) {
    logActionError("budgets", "updateBudget", error);
    return budgetFailure("SAVE_FAILED");
  }
  if (!updated) {
    return budgetFailure("NOT_FOUND");
  }
  if ("error" in updated) {
    return refusal(updated);
  }
  return { data: { id: updated.id } };
}

// On success it redirects, so it only ever returns an error.
export async function deleteBudget(id: unknown): Promise<ActionError<BudgetErrorCode>> {
  const user = await getSignedInUser();
  if (!user) {
    return budgetFailure("NOT_SIGNED_IN");
  }
  const parsedId = budgetIdSchema.safeParse(id);
  if (!parsedId.success) {
    return budgetFailure("NOT_FOUND");
  }

  let deleted: boolean;
  try {
    deleted = await budgets.deleteBudget(user.userId, parsedId.data, thisMonth(new Date()));
  } catch (error) {
    logActionError("budgets", "deleteBudget", error);
    return budgetFailure("DELETE_FAILED");
  }
  if (!deleted) {
    return budgetFailure("NOT_FOUND");
  }
  // The layout doesn't re-render on a redirect: this re-reads the bell, whose alerts went with it (unit 6.2).
  refresh();
  redirect("/budgets?done=deleted");
}
