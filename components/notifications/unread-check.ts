import { z } from "zod";

// The bell's check on returning to the tab (unit 6.2, Question E), apart from React so it is unit-tested. It asks
// only when the last count (from the server or an earlier check) is at least a minute old, and drops an answer
// when the server sent a newer count while it was under way, so a save's count is never overwritten. A failure
// says nothing.

export const CHECK_AFTER_MS = 60_000;
export const UNREAD_COUNT_PATH = "/api/notifications/unread-count";

const answerSchema = z.object({ data: z.object({ count: z.number().int().nonnegative() }) });

export function createUnreadCheck({
  fetchCount = (path: string) => fetch(path, { cache: "no-store" }),
  now = () => Date.now(),
}: {
  fetchCount?: (path: string) => Promise<Response>;
  now?: () => number;
} = {}) {
  // When the shown count was last read or asked for, and how many the server has sent.
  let lastAt = now();
  let serial = 0;
  return {
    // The server rendered a count (a load, a save's refresh, a mark).
    received(): void {
      lastAt = now();
      serial += 1;
    },
    // The new count, or null for no change.
    async check(): Promise<number | null> {
      if (now() - lastAt < CHECK_AFTER_MS) {
        return null;
      }
      lastAt = now();
      const asked = serial;
      try {
        const response = await fetchCount(UNREAD_COUNT_PATH);
        if (!response.ok) {
          return null;
        }
        const parsed = answerSchema.safeParse(await response.json());
        return parsed.success && asked === serial ? parsed.data.data.count : null;
      } catch {
        return null;
      }
    },
  };
}
