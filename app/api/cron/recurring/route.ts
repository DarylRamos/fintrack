import { authorizeCron } from "@/lib/cron/authorize";
import { listDueRules, postRuleEntry } from "@/lib/db/recurring-rules";
import { raiseAlerts } from "@/lib/notifications/raise";
import { type PostingResult, postDueEntries, RecurringPostingError } from "@/lib/recurring/posting";

// The daily recurring posting job, run by the `recurring` schedule in vercel.json (00:05 Asia/Singapore,
// Question B). It checks the CRON_SECRET, then adds every due entry of every running rule
// (lib/recurring/posting.ts), one date per database transaction; the unique key on rule and date means a
// repeated or concurrent run adds nothing twice (invariant 8). Logs hold counts and error names only:
// never a user ID, rule ID, amount, description or error message. See
// context/feature-specs/phase-4/4.2-daily-recurring-posting.md.

// Vercel's Hobby limit is 300 seconds; the run starts no entry after 40.
export const maxDuration = 60;

const noStore = { "Cache-Control": "no-store" };

function errorResponse(status: number, code: string, message: string, data?: PostingResult): Response {
  const body = data === undefined ? { error: { code, message } } : { error: { code, message }, data };
  return Response.json(body, { status, headers: noStore });
}

function describeCounts(result: PostingResult): string {
  return (
    `today ${result.today}, rules ${result.rules}, added ${result.added}, already added ${result.alreadyAdded}, ` +
    `paused ${result.paused}, failed ${result.failed}, alerts ${result.alerts}, alerts failed ${result.alertsFailed}, more ${result.more ? "yes" : "no"}`
  );
}

export async function POST(request: Request): Promise<Response> {
  const auth = authorizeCron(request.headers.get("authorization"), process.env.CRON_SECRET);
  if (auth === "not-configured") {
    return errorResponse(500, "CRON_NOT_CONFIGURED", "Scheduled jobs are not configured.");
  }
  if (auth === "unauthorized") {
    return errorResponse(401, "UNAUTHORIZED", "Unauthorized.");
  }

  const runId = request.headers.get("ce-id") ?? "manual";
  try {
    const { result, errorNames, alertErrorNames } = await postDueEntries({
      store: { listDue: listDueRules, post: postRuleEntry },
      alert: raiseAlerts,
      now: () => new Date(),
    });
    // Unit 6.3: the entries are in, so failed alerts don't fail the run; they are only logged.
    if (result.alertsFailed > 0) {
      console.error(`recurring: alerts failed (errors ${alertErrorNames.join(" ")}, run ${runId})`);
    }
    if (result.failed > 0) {
      console.error(`recurring: failed (${describeCounts(result)}, errors ${errorNames.join(" ")}, run ${runId})`);
      return errorResponse(500, "RECURRING_POSTING_FAILED", "Some recurring entries couldn't be added.", result);
    }
    console.log(`recurring: ok (${describeCounts(result)}, run ${runId})`);
    return Response.json({ data: result }, { headers: noStore });
  } catch (error) {
    if (error instanceof RecurringPostingError) {
      const cause = error.cause instanceof Error ? error.cause.name : "UnknownError";
      console.error(`recurring: database failed (${cause}, ${describeCounts(error.progress)}, run ${runId})`);
      return errorResponse(503, "DATABASE_UNAVAILABLE", "Database unavailable.");
    }
    console.error(`recurring: failed (${error instanceof Error ? error.name : "UnknownError"}, run ${runId})`);
    return errorResponse(500, "RECURRING_POSTING_FAILED", "Recurring posting failed.");
  }
}
