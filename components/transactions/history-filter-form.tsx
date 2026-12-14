"use client";

import { Search } from "lucide-react";
import { useSyncExternalStore } from "react";

import { FormField } from "@/components/auth/form-field";
import { authInputClass, selectClass } from "@/components/auth/styles";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import type { CategoryView } from "@/lib/categories/starter";
import type { FilterAccount } from "@/lib/db/accounts";
import { DATE_PRESET_LABELS, DATE_PRESETS, type DatePreset, datePresets, matchPreset } from "@/lib/history/presets";
import { cn } from "@/lib/utils";
import {
  DATE_ORDER_MESSAGE,
  HISTORY_TYPES,
  type HistoryFilters as Filters,
  type HistoryType,
  SEARCH_MAX_LENGTH,
  searchParam,
} from "@/lib/validation/history";
import {
  EARLIEST_TRANSACTION_DATE,
  isCalendarDate,
  latestTransactionDate,
  todayIsoDate,
} from "@/lib/validation/transaction";

// The history's filter fields, shown in the Filters sheet (history-filters.tsx, which holds the draft and
// applies it). A select or a complete date applies when it changes, Search on Enter or when it loses
// focus. Apart from the sheet so it can be render-tested directly (the sheet's content is portalled). See
// context/feature-specs/phase-2/2.6-transaction-history-filters.md, Pages and UI.

export const FILTER_FORM_ID = "history-filters";

const TYPE_LABELS: Readonly<Record<HistoryType, string>> = {
  expense: "Expenses",
  income: "Income",
  transfer: "Transfers",
};

// The browser's own day (unit 2.2's rule); null while rendering on the server.
function subscribeNever(): () => void {
  return () => {};
}

function serverToday(): string | null {
  return null;
}

function isUsableDate(value: string): boolean {
  return value === "" || (isCalendarDate(value) && value >= EARLIEST_TRANSACTION_DATE && value <= latestTransactionDate());
}

export interface FilterDraft {
  from: string;
  to: string;
  type: HistoryType | null;
  accountId: string;
  categoryId: string;
  tagId: string;
  search: string;
}

export function toDraft(address: Filters): FilterDraft {
  return {
    from: address.from ?? "",
    to: address.to ?? "",
    type: address.type,
    accountId: address.accountId ?? "",
    categoryId: address.categoryId ?? "",
    tagId: address.tagId ?? "",
    search: address.search ?? "",
  };
}

export function toFilters(draft: FilterDraft): Filters {
  return {
    from: draft.from || null,
    to: draft.to || null,
    type: draft.type,
    accountId: draft.accountId || null,
    categoryId: draft.categoryId || null,
    tagId: draft.tagId || null,
    search: searchParam(draft.search),
  };
}

function accountLabel(account: FilterAccount): string {
  return `${account.name} · ${account.currency}${account.deleted ? " (deleted)" : ""}`;
}

export interface HistoryFilterFormProps {
  draft: FilterDraft;
  // Custom range chosen in the Date select before any date changes.
  customChosen: boolean;
  accounts: readonly FilterAccount[];
  categories: readonly CategoryView[];
  tags: readonly { id: string; name: string }[];
  onDraft: (next: FilterDraft) => void;
  onApply: (next: FilterDraft) => void;
  onCustomChosen: (chosen: boolean) => void;
  onSearchBlur: () => void;
}

export function HistoryFilterForm({
  draft,
  customChosen,
  accounts,
  categories,
  tags,
  onDraft,
  onApply,
  onCustomChosen,
  onSearchBlur,
}: HistoryFilterFormProps) {
  const today = useSyncExternalStore(subscribeNever, todayIsoDate, serverToday);

  function setType(value: string) {
    const type = (HISTORY_TYPES as readonly string[]).includes(value) ? (value as HistoryType) : null;
    const category = categories.find((item) => item.id === draft.categoryId);
    const categoryFits = category !== undefined && type !== "transfer" && (type === null || type === category.type);
    onApply({
      ...draft,
      type,
      categoryId: categoryFits ? draft.categoryId : "",
      tagId: type === "transfer" ? "" : draft.tagId,
    });
  }

  function setPreset(value: string) {
    const preset = value as DatePreset;
    if (preset === "custom" || today === null) {
      onCustomChosen(true);
      return;
    }
    const range = datePresets(today)[preset];
    onCustomChosen(false);
    onApply({ ...draft, from: range.from ?? "", to: range.to ?? "" });
  }

  function setDate(field: "from" | "to", value: string) {
    const next = { ...draft, [field]: value };
    onCustomChosen(false);
    // A date applies once it is complete (a phone's picker gives it whole; typing gives a part first).
    if (isUsableDate(value)) {
      onApply(next);
    } else {
      onDraft(next);
    }
  }

  const transfers = draft.type === "transfer";
  const dateError = draft.from !== "" && draft.to !== "" && draft.from > draft.to ? DATE_ORDER_MESSAGE : undefined;
  const preset: DatePreset = customChosen
    ? "custom"
    : today === null
      ? draft.from === "" && draft.to === ""
        ? "all"
        : "custom"
      : matchPreset(draft.from || null, draft.to || null, today);
  const active = accounts.filter((account) => !account.archived && !account.deleted);
  const archived = accounts.filter((account) => account.archived && !account.deleted);
  const deleted = accounts.filter((account) => account.deleted);
  const categoryOptions = (type: "expense" | "income") =>
    categories
      .filter((category) => category.type === type)
      .map((category) => (
        <NativeSelectOption key={category.id} value={category.id}>
          {category.name}
        </NativeSelectOption>
      ));

  return (
    <form
      id={FILTER_FORM_ID}
      role="search"
      aria-label="Filter transactions"
      onSubmit={(event) => {
        event.preventDefault();
        onApply(draft);
      }}
      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
    >
      <div className="sm:col-span-2">
        <FormField id="history-search" label="Search">
          {(control) => (
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                {...control}
                type="search"
              enterKeyHint="search"
                placeholder="Description or note"
                maxLength={SEARCH_MAX_LENGTH}
                value={draft.search}
                onChange={(event) => onDraft({ ...draft, search: event.target.value })}
                onBlur={onSearchBlur}
                className={cn(authInputClass, "w-full pl-9")}
              />
            </div>
          )}
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField id="history-type" label="Type">
          {(control) => (
            <NativeSelect
              {...control}
              value={draft.type ?? ""}
              onChange={(event) => setType(event.target.value)}
              className={selectClass}
            >
              <NativeSelectOption value="">All types</NativeSelectOption>
              {HISTORY_TYPES.map((type) => (
                <NativeSelectOption key={type} value={type}>
                  {TYPE_LABELS[type]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField id="history-account" label="Account">
          {(control) => (
            <NativeSelect
              {...control}
              value={draft.accountId}
              onChange={(event) => onApply({ ...draft, accountId: event.target.value })}
              className={selectClass}
            >
              <NativeSelectOption value="">All accounts</NativeSelectOption>
              {active.map((account) => (
                <NativeSelectOption key={account.id} value={account.id}>
                  {accountLabel(account)}
                </NativeSelectOption>
              ))}
              {archived.length > 0 ? (
                <NativeSelectOptGroup label="Archived">
                  {archived.map((account) => (
                    <NativeSelectOption key={account.id} value={account.id}>
                      {accountLabel(account)}
                    </NativeSelectOption>
                  ))}
                </NativeSelectOptGroup>
              ) : null}
              {deleted.length > 0 ? (
                <NativeSelectOptGroup label="Deleted">
                  {deleted.map((account) => (
                    <NativeSelectOption key={account.id} value={account.id}>
                      {accountLabel(account)}
                    </NativeSelectOption>
                  ))}
                </NativeSelectOptGroup>
              ) : null}
            </NativeSelect>
          )}
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField id="history-date" label="Date">
          {(control) => (
            <NativeSelect
              {...control}
              value={preset}
              onChange={(event) => setPreset(event.target.value)}
              className={selectClass}
            >
              {DATE_PRESETS.map((item) => (
                <NativeSelectOption key={item} value={item}>
                  {DATE_PRESET_LABELS[item]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </div>
      <FormField id="history-from" label="From">
        {(control) => (
          <Input
            {...control}
            type="date"
            min={EARLIEST_TRANSACTION_DATE}
            max={today ? latestTransactionDate(today) : undefined}
            value={draft.from}
            onChange={(event) => setDate("from", event.target.value)}
            className={cn(authInputClass, "w-full tabular-nums")}
          />
        )}
      </FormField>
      <FormField id="history-to" label="To" error={dateError}>
        {(control) => (
          <Input
            {...control}
            type="date"
            min={EARLIEST_TRANSACTION_DATE}
            max={today ? latestTransactionDate(today) : undefined}
            value={draft.to}
            onChange={(event) => setDate("to", event.target.value)}
            className={cn(authInputClass, "w-full tabular-nums")}
          />
        )}
      </FormField>
      <div className="sm:col-span-2">
        <FormField id="history-category" label="Category">
          {(control) => (
            <NativeSelect
              {...control}
              value={transfers ? "" : draft.categoryId}
              disabled={transfers}
              onChange={(event) => onApply({ ...draft, categoryId: event.target.value })}
              className={selectClass}
            >
              <NativeSelectOption value="">All categories</NativeSelectOption>
              {draft.type === "expense" || draft.type === "income" ? (
                categoryOptions(draft.type)
              ) : (
                <>
                  <NativeSelectOptGroup label="Expense">{categoryOptions("expense")}</NativeSelectOptGroup>
                  <NativeSelectOptGroup label="Income">{categoryOptions("income")}</NativeSelectOptGroup>
                </>
              )}
            </NativeSelect>
          )}
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField id="history-tag" label="Tag">
          {(control) => (
            <NativeSelect
              {...control}
              value={transfers ? "" : draft.tagId}
              disabled={transfers}
              onChange={(event) => onApply({ ...draft, tagId: event.target.value })}
              className={selectClass}
            >
              <NativeSelectOption value="">All tags</NativeSelectOption>
              {tags.map((tag) => (
                <NativeSelectOption key={tag.id} value={tag.id}>
                  {tag.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </div>
    </form>
  );
}
