"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { type ActionError, type ActionResult, failure, type FieldErrors, logActionError } from "@/lib/actions/result";
import { getSignedInUser } from "@/lib/auth/session";
import * as rules from "@/lib/db/recurring-rules";
import { alertAfterSave } from "@/lib/notifications/raise";
import { todayInAppZone } from "@/lib/recurring/today";
import {
  newRuleSchema,
  RULES_MAX,
  ruleIdSchema,
  ruleUpdateSchema,
  START_FROM_TODAY_MESSAGE,
} from "@/lib/validation/recurring";
import { ACCOUNT_MESSAGE, CATEGORY_MESSAGE } from "@/lib/validation/transaction";

// Adding, changing, pausing, resuming and deleting the user's recurring rules (unit 4.1a). Each is a public
// endpoint: a session that finished 2FA first (invariant 6), then Zod, then the data layer with the
// session's user ID (never one from input) and the app's "today" (lib/recurring/today.ts, Question D).
// Unit 4.2 (Question C): when a saved, edited or resumed rule is due today, today's entry is added straight
// after the save, through the daily job's own step (postRuleEntry); if that fails, the save still stands
// and the job adds the entry that night. Adding and editing happen in dialogs, so they return the rule's ID and the page
// refreshes itself (the actions never call the server `refresh()`, as on Accounts); deleting redirects to
// the Recurring page with a short-lived `done` value (`redirect` runs outside every `try`). Never logs
// amounts, descriptions, dates, names or IDs. See context/feature-specs/phase-4/4.1a-recurring-rules.md.

export type RuleErrorCode =
  | "NOT_SIGNED_IN"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "ACCOUNT_ARCHIVED"
  | "SAVE_FAILED"
  | "DELETE_FAILED";

const MESSAGES: Record<RuleErrorCode, string> = {
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  INVALID_INPUT: "Check the highlighted fields.",
  NOT_FOUND: "This recurring transaction no longer exists.",
  ACCOUNT_ARCHIVED: "Its account is archived. Restore the account first, or move this to another account.",
  SAVE_FAILED: "Couldn't save this recurring transaction. Try again.",
  DELETE_FAILED: "Couldn't delete this recurring transaction. Try again.",
};

const LIMIT_MESSAGE = `You can have up to ${RULES_MAX} recurring transactions.`;

// `postedToday`: today's entry was added with the save (unit 4.2, Question C).
export type SaveRuleResult = ActionResult<{ id: string; postedToday: boolean }, RuleErrorCode>;
export type RuleChangeResult = ActionResult<{ nextDueOn: string | null; postedToday: boolean }, RuleErrorCode>;

// Adds today's entry when the rule is running and due today. The rule's next date afterwards, or
// undefined when nothing was added (an error is logged by name only, and the job adds it that night).
async function postIfDueToday(
  userId: string,
  rule: rules.RuleView,
  today: string,
  action: string,
): Promise<{ nextDueOn: string | null } | undefined> {
  if (rule.paused || rule.nextDueOn !== today) {
    return undefined;
  }
  try {
    const outcome = await rules.postRuleEntry(userId, rule.id, today);
    if (outcome.result !== "added") {
      return undefined;
    }
    // Unit 6.3: its alerts, as for an entry saved by hand. Never throws.
    await alertAfterSave(userId, outcome.entry);
    return { nextDueOn: outcome.nextDueOn };
  } catch (error) {
    logActionError("recurring", action, error);
    return undefined;
  }
}

function ruleFailure(code: RuleErrorCode, fieldErrors?: FieldErrors): ActionError<RuleErrorCode> {
  return failure(code, MESSAGES[code], fieldErrors);
}

function refusal(refused: rules.RuleRefused, postedCount = 0): ActionError<RuleErrorCode> {
  switch (refused.error) {
    case "account":
      return ruleFailure("INVALID_INPUT", { accountId: [ACCOUNT_MESSAGE] });
    case "category":
      return ruleFailure("INVALID_INPUT", { categoryId: [CATEGORY_MESSAGE] });
    case "starts-on":
      return ruleFailure("INVALID_INPUT", { startsOn: [START_FROM_TODAY_MESSAGE] });
    case "occurrence-limit":
      return ruleFailure("INVALID_INPUT", {
        endsAfter: [`It has already added ${postedCount} ${postedCount === 1 ? "entry" : "entries"}.`],
      });
    case "limit":
      // A form-level message: no field is wrong.
      return failure<RuleErrorCode>("INVALID_INPUT", LIMIT_MESSAGE);
    case "account-archived":
      return ruleFailure("ACCOUNT_ARCHIVED");
  }
}

export async function createRecurringRule(input: unknown): Promise<SaveRuleResult> {
  const user = await getSignedInUser();
  if (!user) {
    return ruleFailure("NOT_SIGNED_IN");
  }
  const parsed = newRuleSchema.safeParse(input);
  if (!parsed.success) {
    return ruleFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  const today = todayInAppZone();
  let created: Awaited<ReturnType<typeof rules.createRule>>;
  try {
    created = await rules.createRule(user.userId, parsed.data, today);
  } catch (error) {
    logActionError("recurring", "createRecurringRule", error);
    return ruleFailure("SAVE_FAILED");
  }
  if ("error" in created) {
    return refusal(created);
  }
  const posted = await postIfDueToday(user.userId, created, today, "createRecurringRule");
  return { data: { id: created.id, postedToday: posted !== undefined } };
}

export async function updateRecurringRule(id: unknown, input: unknown): Promise<SaveRuleResult> {
  const user = await getSignedInUser();
  if (!user) {
    return ruleFailure("NOT_SIGNED_IN");
  }
  const parsedId = ruleIdSchema.safeParse(id);
  if (!parsedId.success) {
    return ruleFailure("NOT_FOUND");
  }
  // Any real start here: the data layer refuses a changed start before today, against the saved one.
  const parsed = ruleUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return ruleFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  const today = todayInAppZone();
  let updated: Awaited<ReturnType<typeof rules.updateRule>>;
  try {
    updated = await rules.updateRule(user.userId, parsedId.data, parsed.data, today);
  } catch (error) {
    logActionError("recurring", "updateRecurringRule", error);
    return ruleFailure("SAVE_FAILED");
  }
  if (!updated) {
    return ruleFailure("NOT_FOUND");
  }
  if ("error" in updated) {
    // The count is only for the wording; a second read costs nothing here, the save already failed.
    const posted = updated.error === "occurrence-limit" ? ((await rules.getRule(user.userId, parsedId.data))?.postedCount ?? 0) : 0;
    return refusal(updated, posted);
  }
  const postedNow = await postIfDueToday(user.userId, updated, today, "updateRecurringRule");
  return { data: { id: updated.id, postedToday: postedNow !== undefined } };
}

export async function pauseRecurringRule(id: unknown): Promise<RuleChangeResult> {
  const user = await getSignedInUser();
  if (!user) {
    return ruleFailure("NOT_SIGNED_IN");
  }
  const parsedId = ruleIdSchema.safeParse(id);
  if (!parsedId.success) {
    return ruleFailure("NOT_FOUND");
  }

  let paused: boolean;
  try {
    paused = await rules.pauseRule(user.userId, parsedId.data);
  } catch (error) {
    logActionError("recurring", "pauseRecurringRule", error);
    return ruleFailure("SAVE_FAILED");
  }
  return paused ? { data: { nextDueOn: null, postedToday: false } } : ruleFailure("NOT_FOUND");
}

export async function resumeRecurringRule(id: unknown): Promise<RuleChangeResult> {
  const user = await getSignedInUser();
  if (!user) {
    return ruleFailure("NOT_SIGNED_IN");
  }
  const parsedId = ruleIdSchema.safeParse(id);
  if (!parsedId.success) {
    return ruleFailure("NOT_FOUND");
  }

  const today = todayInAppZone();
  let resumed: Awaited<ReturnType<typeof rules.resumeRule>>;
  try {
    resumed = await rules.resumeRule(user.userId, parsedId.data, today);
  } catch (error) {
    logActionError("recurring", "resumeRecurringRule", error);
    return ruleFailure("SAVE_FAILED");
  }
  if (!resumed) {
    return ruleFailure("NOT_FOUND");
  }
  if ("error" in resumed) {
    return refusal(resumed);
  }
  const posted = await postIfDueToday(user.userId, resumed, today, "resumeRecurringRule");
  return { data: { nextDueOn: posted ? posted.nextDueOn : resumed.nextDueOn, postedToday: posted !== undefined } };
}

// On success it redirects, so it only ever returns an error.
export async function deleteRecurringRule(id: unknown): Promise<ActionError<RuleErrorCode>> {
  const user = await getSignedInUser();
  if (!user) {
    return ruleFailure("NOT_SIGNED_IN");
  }
  const parsedId = ruleIdSchema.safeParse(id);
  if (!parsedId.success) {
    return ruleFailure("NOT_FOUND");
  }

  let deleted: boolean;
  try {
    deleted = await rules.deleteRule(user.userId, parsedId.data);
  } catch (error) {
    logActionError("recurring", "deleteRecurringRule", error);
    return ruleFailure("DELETE_FAILED");
  }
  if (!deleted) {
    return ruleFailure("NOT_FOUND");
  }
  redirect("/transactions/recurring?done=deleted");
}
