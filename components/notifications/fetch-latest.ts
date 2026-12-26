import { z } from "zod";

import { latestSchema, type LatestNotifications } from "@/lib/validation/notification";

export const LATEST_PATH = "/api/notifications/latest";

const answerSchema = z.object({ data: latestSchema });

// The bell's panel (unit 6.2): the newest notifications, or null when they can't be read.
export async function fetchLatest(
  request: (path: string) => Promise<Response> = (path) => fetch(path, { cache: "no-store" }),
): Promise<LatestNotifications | null> {
  try {
    const response = await request(LATEST_PATH);
    if (!response.ok) {
      return null;
    }
    const parsed = answerSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.data : null;
  } catch {
    return null;
  }
}
