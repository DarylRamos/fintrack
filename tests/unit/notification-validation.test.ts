import { describe, expect, test } from "vitest";

import {
  markAllUpToSchema,
  notificationFilterParam,
  notificationIdSchema,
  notificationPageParam,
} from "@/lib/validation/notification";

// What the Notifications page and its actions accept (unit 6.2).

describe("notification input", () => {
  test("an ID is a UUID", () => {
    expect(notificationIdSchema.safeParse("7d444840-9dc0-41c8-8f38-8a7b1e2f4a10").success).toBe(true);
    for (const bad of ["", "1", null, undefined, { id: "x" }]) {
      expect(notificationIdSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("Mark all's moment is an ISO timestamp", () => {
    expect(markAllUpToSchema.safeParse(new Date(0).toISOString()).success).toBe(true);
    for (const bad of ["", "2026-12-26", "yesterday", 0, null]) {
      expect(markAllUpToSchema.safeParse(bad).success).toBe(false);
    }
  });

  test("a filter it doesn't know reads as all", () => {
    expect(["unread", "read", "all", ["read", "unread"]].map(notificationFilterParam)).toEqual(["unread", "read", "all", "read"]);
    for (const odd of [undefined, "", "Unread", "deleted", []]) {
      expect(notificationFilterParam(odd)).toBe("all");
    }
  });

  test("a bad page number reads as the first page", () => {
    expect(notificationPageParam("2")).toBe(2);
    expect(notificationPageParam(["3", "4"])).toBe(3);
    for (const bad of [undefined, "", "0", "-1", "1.5", "x", "1e3", "9999999", []]) {
      expect(notificationPageParam(bad)).toBe(1);
    }
  });
});
