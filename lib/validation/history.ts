import { z } from "zod";

import {
  DESCRIPTION_MAX_LENGTH,
  EARLIEST_TRANSACTION_DATE,
  isCalendarDate,
  latestTransactionDate,
  type TransactionType,
} from "@/lib/validation/transaction";

// The transaction history's filters (unit 2.6), read from the Transactions page's address. Shared by the
// page (server) and the filter form (browser); holds no secrets. A bad value is ignored, never an error:
// the filter shows as empty and the rest still apply. `ownFilters` then drops any ID that isn't one of the
// user's own, so the history query only ever sees the user's IDs. Pure; never throws. See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, Validation and the Address.

export const HISTORY_TYPES = ["expense", "income", "transfer"] as const;
export type HistoryType = (typeof HISTORY_TYPES)[number];

export interface HistoryFilters {
  // YYYY-MM-DD, inclusive; null for open-ended.
  from: string | null;
  to: string | null;
  type: HistoryType | null;
  accountId: string | null;
  categoryId: string | null;
  tagId: string | null;
  // Trimmed, 1 to 100 characters.
  search: string | null;
}

export const EMPTY_FILTERS: HistoryFilters = {
  from: null,
  to: null,
  type: null,
  accountId: null,
  categoryId: null,
  tagId: null,
  search: null,
};

export const SEARCH_MAX_LENGTH = DESCRIPTION_MAX_LENGTH;
export const PAGE_MAX = 10_000;
export const DATE_ORDER_MESSAGE = "Choose a date on or after From.";

export type SearchParamsRecord = Readonly<Record<string, string | string[] | undefined>>;

export interface ParsedHistoryParams {
  // What the query uses: with From after To, both dates are null here.
  filters: HistoryFilters;
  // The dates the fields show: valid ones, even when From is after To, so the user can fix them.
  dates: { from: string | null; to: string | null };
  page: number;
  dateError: string | null;
}

// A parameter given twice uses its first value.
function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function dateParam(value: string | undefined): string | null {
  return value !== undefined &&
    isCalendarDate(value) &&
    value >= EARLIEST_TRANSACTION_DATE &&
    value <= latestTransactionDate()
    ? value
    : null;
}

const uuidSchema = z.uuid();

function idParam(value: string | undefined): string | null {
  return value !== undefined && uuidSchema.safeParse(value).success ? value.toLowerCase() : null;
}

function typeParam(value: string | undefined): HistoryType | null {
  return (HISTORY_TYPES as readonly string[]).includes(value ?? "") ? (value as HistoryType) : null;
}

// Trimmed, 1 to 100 characters (counted as characters, as the description), no control characters.
export function searchParam(value: string | undefined): string | null {
  const text = value?.trim() ?? "";
  return text !== "" && [...text].length <= SEARCH_MAX_LENGTH && !/\p{Cc}/u.test(text) ? text : null;
}

function pageParam(value: string | undefined): number {
  if (value === undefined || !/^\d{1,5}$/.test(value)) {
    return 1;
  }
  const page = Number(value);
  return page >= 1 && page <= PAGE_MAX ? page : 1;
}

export function parseHistoryParams(params: SearchParamsRecord): ParsedHistoryParams {
  const from = dateParam(first(params.from));
  const to = dateParam(first(params.to));
  const reversed = from !== null && to !== null && from > to;
  return {
    filters: {
      from: reversed ? null : from,
      to: reversed ? null : to,
      type: typeParam(first(params.type)),
      accountId: idParam(first(params.account)),
      categoryId: idParam(first(params.category)),
      tagId: idParam(first(params.tag)),
      search: searchParam(first(params.q)),
    },
    dates: { from, to },
    page: pageParam(first(params.page)),
    dateError: reversed ? DATE_ORDER_MESSAGE : null,
  };
}

// The user's own lists, as the page reads them.
export interface OwnLists {
  accountIds: readonly string[];
  categories: readonly { id: string; type: TransactionType }[];
  tagIds: readonly string[];
}

// Drops any ID that isn't in the user's own lists (another user's, or a tag deleted since), a category of
// the other type, and Category and Tag with Transfers (transfers have neither).
export function ownFilters(filters: HistoryFilters, lists: OwnLists): HistoryFilters {
  const transfers = filters.type === "transfer";
  const category = lists.categories.find((item) => item.id === filters.categoryId);
  const categoryFits =
    category !== undefined && !transfers && (filters.type === null || filters.type === category.type);
  return {
    ...filters,
    accountId: filters.accountId !== null && lists.accountIds.includes(filters.accountId) ? filters.accountId : null,
    categoryId: categoryFits ? filters.categoryId : null,
    tagId: !transfers && filters.tagId !== null && lists.tagIds.includes(filters.tagId) ? filters.tagId : null,
  };
}

export function hasFilters(filters: HistoryFilters): boolean {
  return Object.values(filters).some((value) => value !== null);
}
