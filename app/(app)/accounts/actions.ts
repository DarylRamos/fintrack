"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { type ActionResult, failure, type FieldErrors, logActionError } from "@/lib/actions/result";
import { removeLeftoverFiles } from "@/lib/attachments/cleanup";
import { getSignedInUser } from "@/lib/auth/session";
import * as accounts from "@/lib/db/accounts";
import type { AccountView } from "@/lib/db/accounts";
import {
  ACCOUNTS_MAX,
  accountIdSchema,
  accountSchema,
  CONFIRM_NAME_MESSAGE,
  deleteAccountSchema,
} from "@/lib/validation/account";

// Adding, changing, archiving and deleting the user's accounts (unit 2.4). Each is a public endpoint: a
// session that finished 2FA first (invariant 6), then Zod, then the data layer with the session's user
// ID (never one from input). They return a result, except a successful delete, which redirects to the
// list with a short-lived `done` value for its status line (deleting happens on the account's own page
// since the owner's UI change of 2026-11-29; `redirect` runs outside every `try`). Only a successful
// delete, which leaves the page, calls the server `refresh()` (unit 6.2): after a save the transaction form's fresh key (unit 2.3) would reset a half-filled form when its New
// account dialog saves, so the account pages call `router.refresh()` themselves and the transaction form
// adds the returned account to its own list. Never logs account names, balances or IDs. See
// context/feature-specs/phase-2/2.4-accounts.md, Server Actions.

export type AccountErrorCode =
  | "NOT_SIGNED_IN"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "IN_USE"
  | "SAVE_FAILED"
  | "DELETE_FAILED";

const MESSAGES: Record<AccountErrorCode, string> = {
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  INVALID_INPUT: "Check the highlighted fields.",
  NOT_FOUND: "That account no longer exists.",
  IN_USE: "Transactions use this account. Archive it first to delete it with its transactions.",
  SAVE_FAILED: "Couldn't save this account. Try again.",
  DELETE_FAILED: "Couldn't delete this account. Try again.",
};

const DUPLICATE_NAME_MESSAGE = "You already have an account called that.";
const CURRENCY_IN_USE_MESSAGE =
  "Transactions, transfers or recurring transactions use this account, so its currency can't change.";
const LIMIT_MESSAGE = `You can have up to ${ACCOUNTS_MAX} accounts.`;

export type AccountActionResult = ActionResult<AccountView, AccountErrorCode>;
export type AccountChangeResult = ActionResult<null, AccountErrorCode>;
// Archiving says how many recurring rules it paused (unit 4.1b, Question H); restoring pauses none.
export type ArchiveResult = ActionResult<{ pausedRules: number }, AccountErrorCode>;

function accountFailure(code: AccountErrorCode, fieldErrors?: FieldErrors) {
  return failure(code, MESSAGES[code], fieldErrors);
}

function refusal(refused: accounts.AccountRefused) {
  switch (refused.error) {
    case "duplicate":
      return accountFailure("INVALID_INPUT", { name: [DUPLICATE_NAME_MESSAGE] });
    case "currency-in-use":
      return accountFailure("INVALID_INPUT", { currency: [CURRENCY_IN_USE_MESSAGE] });
    case "limit":
      // A form-level message: no field is wrong.
      return failure<AccountErrorCode>("INVALID_INPUT", LIMIT_MESSAGE);
  }
}

export async function createAccount(input: unknown): Promise<AccountActionResult> {
  const user = await getSignedInUser();
  if (!user) {
    return accountFailure("NOT_SIGNED_IN");
  }
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) {
    return accountFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  let created: Awaited<ReturnType<typeof accounts.createAccount>>;
  try {
    created = await accounts.createAccount(user.userId, parsed.data);
  } catch (error) {
    logActionError("accounts", "createAccount", error);
    return accountFailure("SAVE_FAILED");
  }
  return "error" in created ? refusal(created) : { data: created };
}

export async function updateAccount(id: unknown, input: unknown): Promise<AccountActionResult> {
  const user = await getSignedInUser();
  if (!user) {
    return accountFailure("NOT_SIGNED_IN");
  }
  const parsedId = accountIdSchema.safeParse(id);
  if (!parsedId.success) {
    return accountFailure("NOT_FOUND");
  }
  const parsed = accountSchema.safeParse(input);
  if (!parsed.success) {
    return accountFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  let updated: Awaited<ReturnType<typeof accounts.updateAccount>>;
  try {
    updated = await accounts.updateAccount(user.userId, parsedId.data, parsed.data);
  } catch (error) {
    logActionError("accounts", "updateAccount", error);
    return accountFailure("SAVE_FAILED");
  }
  if (!updated) {
    return accountFailure("NOT_FOUND");
  }
  return "error" in updated ? refusal(updated) : { data: updated };
}

export async function setAccountArchived(id: unknown, archived: unknown): Promise<ArchiveResult> {
  const user = await getSignedInUser();
  if (!user) {
    return accountFailure("NOT_SIGNED_IN");
  }
  const parsedId = accountIdSchema.safeParse(id);
  if (!parsedId.success) {
    return accountFailure("NOT_FOUND");
  }
  const parsedArchived = z.boolean().safeParse(archived);
  if (!parsedArchived.success) {
    return accountFailure("INVALID_INPUT");
  }

  let changed: { pausedRules: number } | null;
  try {
    changed = parsedArchived.data
      ? await accounts.archiveAccount(user.userId, parsedId.data)
      : (await accounts.setAccountArchived(user.userId, parsedId.data, false))
        ? { pausedRules: 0 }
        : null;
  } catch (error) {
    logActionError("accounts", "setAccountArchived", error);
    return accountFailure("SAVE_FAILED");
  }
  return changed ? { data: changed } : accountFailure("NOT_FOUND");
}

// On success it redirects, so it only ever returns an error. `options` is the dialog's checkbox and typed
// name (unit 2.5, owner's answers F and F4).
export async function deleteAccount(id: unknown, options: unknown): Promise<AccountChangeResult> {
  const user = await getSignedInUser();
  if (!user) {
    return accountFailure("NOT_SIGNED_IN");
  }
  const parsedId = accountIdSchema.safeParse(id);
  if (!parsedId.success) {
    return accountFailure("NOT_FOUND");
  }
  const parsedOptions = deleteAccountSchema.safeParse(options);
  if (!parsedOptions.success) {
    return accountFailure("INVALID_INPUT", { confirmName: [CONFIRM_NAME_MESSAGE] });
  }

  let result: accounts.DeleteAccountResult;
  try {
    result = await accounts.deleteAccount(user.userId, parsedId.data, parsedOptions.data);
  } catch (error) {
    logActionError("accounts", "deleteAccount", error);
    return accountFailure("DELETE_FAILED");
  }
  switch (result) {
    case "deleted":
      // Receipts of entries deleted with it were detached; their files go after the response (unit 2.7).
      after(() => removeLeftoverFiles(user.userId));
      // The box is only offered for an archived account with history, which went with it when checked.
      // The layout doesn't re-render on a redirect: this re-reads the bell, whose alerts went with it (unit 6.2).
      refresh();
      redirect(parsedOptions.data.deleteHistory ? "/accounts?done=deleted-all" : "/accounts?done=deleted");
    case "missing":
      return accountFailure("NOT_FOUND");
    case "in-use":
      return accountFailure("IN_USE");
    case "confirm":
      return accountFailure("INVALID_INPUT", { confirmName: [CONFIRM_NAME_MESSAGE] });
  }
}
