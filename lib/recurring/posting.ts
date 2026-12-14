import { todayInAppZone } from "./today";

// The daily recurring posting run (unit 4.2), called by POST /api/cron/recurring. It adds every due entry
// of every running rule, one date at a time, oldest first, so a rule that missed dates (a skipped run, an
// outage) catches up, each entry dated its own date (Question A). Each date is its own database
// transaction in the store, and the unique (`recurring_rule_id`, `recurring_on`) allows one entry per
// date, so a repeated, concurrent or stopped run is harmless: the next run continues from each rule's next
// date (invariant 8, success criterion 5). The store and the clock are passed in, so it holds no server
// code and tests run it with fakes. See context/feature-specs/phase-4/4.2-daily-recurring-posting.md.

// Due rules are read this many at a time.
export const DUE_PAGE_SIZE = 100;
// Per run: at most this many entries, and none started after this long. The route allows 60 seconds
// (`maxDuration`). Whatever is left stays due for the next run.
export const MAX_ENTRIES_PER_RUN = 1_000;
export const RUN_TIME_BUDGET_MS = 40_000;

// A due rule, as the store lists it: its ID, its owner and the date it is due on. Nothing else.
export interface DueRule {
  id: string;
  userId: string;
  nextDueOn: string;
}

// Where listing continues from: the last rule of the previous page, in (`nextDueOn`, `id`) order.
export interface DueCursor {
  nextDueOn: string;
  id: string;
}

// What adding one date did: the entry was added, or was already there (the rule moved on either way, to
// `nextDueOn`); the rule wasn't due any more (paused, ended, moved or deleted meanwhile); or its account
// is archived or deleted, so the rule was paused instead.
export type PostOutcome =
  | { result: "added" | "already-added"; nextDueOn: string | null }
  | { result: "not-due" }
  | { result: "paused" };

export interface PostingStore {
  listDue(today: string, after: DueCursor | null, limit: number): Promise<DueRule[]>;
  post(userId: string, ruleId: string, today: string): Promise<PostOutcome>;
}

export interface PostingOptions {
  store: PostingStore;
  now: () => Date;
  pageSize?: number;
  maxEntries?: number;
  budgetMs?: number;
}

// Counts only: no ID, amount or description.
export interface PostingResult {
  // The app's date the run used, fixed at its start.
  today: string;
  // Due rules looked at.
  rules: number;
  added: number;
  alreadyAdded: number;
  paused: number;
  // Rules whose posting threw; their dates stay due for the next run.
  failed: number;
  // A limit stopped the run with rules still due.
  more: boolean;
}

export interface PostingRun {
  result: PostingResult;
  // The names of the errors behind `failed`, each once, for the route's log.
  errorNames: string[];
}

// Listing the due rules failed, so the run stopped. `progress` is what it did before; `cause` the error.
export class RecurringPostingError extends Error {
  readonly progress: PostingResult;

  constructor(progress: PostingResult, cause: unknown) {
    super("Recurring posting failed: listing due rules", { cause });
    this.name = "RecurringPostingError";
    this.progress = progress;
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

export async function postDueEntries(options: PostingOptions): Promise<PostingRun> {
  const { store, now } = options;
  const pageSize = options.pageSize ?? DUE_PAGE_SIZE;
  const maxEntries = options.maxEntries ?? MAX_ENTRIES_PER_RUN;
  const budgetMs = options.budgetMs ?? RUN_TIME_BUDGET_MS;
  const started = now();
  const startedAt = started.getTime();
  // Fixed for the whole run, so a run that crosses midnight still adds only the dates due when it began.
  const today = todayInAppZone(started);

  const result: PostingResult = { today, rules: 0, added: 0, alreadyAdded: 0, paused: 0, failed: 0, more: false };
  const errorNames = new Set<string>();
  const withinLimits = () => result.added + result.alreadyAdded < maxEntries && now().getTime() - startedAt < budgetMs;

  let cursor: DueCursor | null = null;
  pages: for (;;) {
    let page: DueRule[];
    try {
      page = await store.listDue(today, cursor, pageSize);
    } catch (error) {
      throw new RecurringPostingError({ ...result }, error);
    }
    for (const rule of page) {
      if (!withinLimits()) {
        result.more = true;
        break pages;
      }
      result.rules += 1;
      try {
        // One date at a time until the rule is no longer due today.
        for (;;) {
          const outcome = await store.post(rule.userId, rule.id, today);
          if (outcome.result === "not-due") {
            break;
          }
          if (outcome.result === "paused") {
            result.paused += 1;
            break;
          }
          if (outcome.result === "added") {
            result.added += 1;
          } else {
            result.alreadyAdded += 1;
          }
          if (outcome.nextDueOn === null || outcome.nextDueOn > today) {
            break;
          }
          if (!withinLimits()) {
            result.more = true;
            break pages;
          }
        }
      } catch (error) {
        // This rule's problem only: the run goes on, and its date stays due.
        result.failed += 1;
        errorNames.add(errorName(error));
      }
    }
    if (page.length < pageSize) {
      break;
    }
    const last = page[page.length - 1];
    // Rules already handled are no longer due. A failed one is behind the cursor (or, if it added some
    // dates before failing, ahead of it once at most), and the cursor only moves forward, so the run ends.
    cursor = { nextDueOn: last.nextDueOn, id: last.id };
  }

  return { result, errorNames: [...errorNames] };
}
