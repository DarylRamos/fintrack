"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { type ActionResult, failure, type FieldErrors, logActionError } from "@/lib/actions/result";
import { getSignedInUser } from "@/lib/auth/session";
import type { LimitRates } from "@/lib/db/budgets";
import { getProfile, saveProfile, type ProfileRefused, type ProfileView } from "@/lib/db/profiles";
import { getRateLookup } from "@/lib/fx/index";
import { isNoRate, latestConversions } from "@/lib/fx/rates";
import type { CurrencyCode } from "@/lib/money/currencies";
import { profileSchema } from "@/lib/validation/profile";

// Saving the Profile page (unit 1.5). A public endpoint: it needs a session that finished 2FA
// (invariant 6), validates its input with Zod, and saves only for the session's user (the user ID
// never comes from input). See context/feature-specs/phase-1/1.5-profile-and-preferred-currency.md.
//
// The result shape is shared with the other data actions (lib/actions/result.ts, unit 2.2); the codes
// and messages are this page's. Auth's NOT_SIGNED_IN message is about email links, so it isn't reused.
//
// Unit 6.1 (Question C, Alternative): changing the preferred currency converts every budget limit at the latest
// rate, in the same database transaction as the profile. The rate is looked up first, outside the transaction;
// the save then checks the currency it was looked up for is still the stored one. A refusal saves nothing. See
// context/feature-specs/phase-6/6.1-budgets-and-usage-indicators.md, Changing the preferred currency.

export type ProfileErrorCode = "NOT_SIGNED_IN" | "INVALID_INPUT" | "STALE" | "SAVE_FAILED";

const MESSAGES: Record<ProfileErrorCode, string> = {
  NOT_SIGNED_IN: "Your session has ended. Sign in again.",
  INVALID_INPUT: "Check the highlighted fields.",
  STALE: "Your profile changed in another tab. Reload and try again.",
  SAVE_FAILED: "Couldn't save your profile. Try again.",
};

export type ProfileActionResult = ActionResult<ProfileView, ProfileErrorCode>;

function profileFailure(code: ProfileErrorCode, fieldErrors?: FieldErrors): ProfileActionResult {
  return failure(code, MESSAGES[code], fieldErrors);
}

// What a currency change needs a rate for (unit 6.3 adds the large-transaction amount).
const NEEDS_RATE = {
  budgets: "Your budgets need one.",
  amount: "Your large-transaction amount needs one.",
  both: "Your budgets and large-transaction amount need one.",
};

function refusal(refused: ProfileRefused, from: CurrencyCode, to: CurrencyCode): ProfileActionResult {
  switch (refused.error) {
    case "stale":
      return profileFailure("STALE");
    case "no-rate":
      return profileFailure("INVALID_INPUT", {
        preferredCurrency: [`Can't change the currency: no recent exchange rate from ${from} to ${to}. ${NEEDS_RATE[refused.needs ?? "budgets"]}`],
      });
    case "too-large": {
      const what = refused.category === null ? "large-transaction amount" : `${refused.category} budget`;
      return profileFailure("INVALID_INPUT", {
        preferredCurrency: [`Can't change the currency: the ${what} would be too large in ${to}.`],
      });
    }
  }
}

// The latest usable rate pair from `from` to `to` (lib/fx/rates.ts's rule: at most 14 days old), or null.
async function limitRates(from: CurrencyCode, to: CurrencyCode): Promise<LimitRates | null> {
  const result = (await latestConversions(getRateLookup(), [from], to, new Date())).get(from);
  if (result === undefined || result === "same" || isNoRate(result)) {
    return null;
  }
  return { fromRate: result.fromRate, toRate: result.toRate };
}

export async function updateProfile(input: unknown): Promise<ProfileActionResult> {
  const user = await getSignedInUser();
  if (!user) {
    return profileFailure("NOT_SIGNED_IN");
  }

  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    return profileFailure("INVALID_INPUT", z.flattenError(parsed.error).fieldErrors);
  }

  let saved: ProfileView | ProfileRefused;
  let from: CurrencyCode;
  try {
    from = (await getProfile(user.userId)).preferredCurrency;
    const to = parsed.data.preferredCurrency;
    const rates = from === to ? null : await limitRates(from, to);
    saved = await saveProfile(user.userId, parsed.data, { expectedCurrency: from, rates });
  } catch (error) {
    logActionError("profile", "updateProfile", error);
    return profileFailure("SAVE_FAILED");
  }
  if ("error" in saved) {
    return refusal(saved, from, parsed.data.preferredCurrency);
  }

  // Re-render the page's server parts, so the account menu shows the new name at once.
  refresh();
  return { data: saved };
}
