import { authorizeCron } from "@/lib/cron/authorize";
import { getRateCoverage, saveRates } from "@/lib/db/fx-rates";
import { getExchangeRateProvider } from "@/lib/fx";
import { FxProviderError } from "@/lib/fx/provider";
import { FxSyncError, syncRates, type SyncResult } from "@/lib/fx/sync";

// The daily exchange rate sync, run by the `fx-rates` schedule in vercel.json (06:00 Asia/Singapore).
// It checks the CRON_SECRET, then stores the ECB's new rates and backfills older ones (lib/fx/sync.ts).
// It only inserts, so a repeated run is harmless and a skipped one is caught up by the next. Logs hold
// counts, dates of public reference rates and error names only: never a URL, a provider's body or an
// error message. See context/feature-specs/phase-3/3.2-daily-fx-rate-sync.md.

// Vercel's Hobby limit is 300 seconds; the sync stops starting requests after 40.
export const maxDuration = 60;

const noStore = { "Cache-Control": "no-store" };

function errorResponse(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message } }, { status, headers: noStore });
}

function describeCause(cause: unknown): string {
  if (cause instanceof FxProviderError) {
    return cause.status === undefined ? `${cause.name} ${cause.kind}` : `${cause.name} ${cause.kind} ${cause.status}`;
  }
  return cause instanceof Error ? cause.name : "UnknownError";
}

function describeProgress(result: SyncResult): string {
  return `inserted ${result.inserted}, requests ${result.requests}, missing quotes ${result.missingQuotes}`;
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
    const result = await syncRates({
      provider: getExchangeRateProvider(),
      store: { coverage: getRateCoverage, save: saveRates },
      now: () => new Date(),
    });
    const backfill = result.backfillComplete ? "done" : "in progress";
    console.log(
      `fx-rates: ok (${describeProgress(result)}, latest ${result.latest ?? "none"}, backfill ${backfill}, run ${runId})`,
    );
    return Response.json({ data: result }, { headers: noStore });
  } catch (error) {
    if (!(error instanceof FxSyncError)) {
      console.error(`fx-rates: failed (${describeCause(error)}, run ${runId})`);
      return errorResponse(500, "FX_SYNC_FAILED", "Exchange rate sync failed.");
    }
    console.error(
      `fx-rates: ${error.failure} failed (${describeCause(error.cause)}, ${describeProgress(error.progress)}, run ${runId})`,
    );
    if (error.failure === "provider") {
      return errorResponse(502, "FX_PROVIDER_FAILED", "Exchange rate provider failed.");
    }
    if (error.failure === "database") {
      return errorResponse(503, "DATABASE_UNAVAILABLE", "Database unavailable.");
    }
    return errorResponse(500, "FX_SYNC_FAILED", "Exchange rate sync failed.");
  }
}
