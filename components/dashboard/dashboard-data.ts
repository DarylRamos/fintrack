import "server-only";

import { cache } from "react";

import { earliestEntryDate } from "@/lib/db/history";
import { getProfile } from "@/lib/db/profiles";
import { todayInAppZone } from "@/lib/recurring/today";

// What both dashboard sections need first (units 5.1 and 5.2): the moment, "today" in the app's time zone, the
// preferred currency and the earliest entry's date. React's cache() shares the answer within one render, as
// lib/auth/session.ts does for the user, so the summary and the breakdown read them once and agree on "today".
// Nothing outlives the request (invariant 9).
export const dashboardBasics = cache(async (userId: string) => {
  const now = new Date();
  const [{ preferredCurrency }, earliest] = await Promise.all([getProfile(userId), earliestEntryDate(userId)]);
  return { now, today: todayInAppZone(now), preferredCurrency, earliest };
});
