"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { accountNav, mainNav } from "./nav-items";

// The browser history behind two phone behaviors (owner's UI change of 2026-12-01). See
// context/architecture.md → Navigation History and context/ui-context.md → Back Button.
//
// 1. The Back button on sub-pages goes to the page the person came from, but only when that page is
//    a FinTrack app page in this tab; otherwise (a bookmark, a new tab, a link from elsewhere) it goes
//    to the page's parent. `canGoBackInApp()` answers that. It asks the Navigation API where the
//    browser has it (the previous entry's address is known), else an index the tracker writes into
//    each entry's history state (0 for the first page this tab opened in the app).
//
// 2. The phone's back gesture (or Android's Back button) closes an open dialog instead of leaving the
//    page. Opening a dialog adds a history entry at the same address (`useCloseOnBack`); Back pops it
//    and closes only the top dialog (the New account dialog over Add transaction, for example). A
//    dialog closed any other way (✕, Cancel, Escape, a save) removes its entry with `history.back()`,
//    so the next Back leaves the page as expected. When the address changed while the dialog was open
//    (a delete that redirects), the entry is left alone: going back then would undo the redirect.
//
// Next.js keeps its own data in `history.state` (`__NA` and the page tree). Entries pushed here copy
// that state, so its router treats them as its own and restores the same page; the custom index can be
// dropped by a Next.js refresh, which the module-level `currentIndex` covers.

const INDEX_KEY = "fintrackIndex";

// The app's sections, from the navigation. A previous entry under one of them is an app page.
const APP_SECTIONS: readonly string[] = [...mainNav, ...accountNav].map((item) => item.href);

let currentIndex = 0;

function readIndex(state: unknown): number | null {
  if (typeof state === "object" && state !== null) {
    const value = (state as Record<string, unknown>)[INDEX_KEY];
    if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
      return value;
    }
  }
  return null;
}

export function isAppPath(pathname: string): boolean {
  return APP_SECTIONS.some((section) => pathname === section || pathname.startsWith(`${section}/`));
}

// The Navigation API's parts used here, typed locally (not every TypeScript DOM library has them).
interface NavigationEntryLike {
  index: number;
  url: string | null;
}
export interface NavigationLike {
  currentEntry: NavigationEntryLike | null;
  entries(): NavigationEntryLike[];
}

// Pure, for the tests: whether the entry before the current one is an app page of this tab.
export function canGoBackFrom(navigation: NavigationLike | undefined, state: unknown, fallbackIndex: number, origin: string): boolean {
  const current = navigation?.currentEntry;
  if (navigation && current) {
    if (current.index <= 0) {
      return false;
    }
    const previous = navigation.entries().find((entry) => entry.index === current.index - 1);
    if (!previous?.url) {
      return false;
    }
    const url = new URL(previous.url);
    return url.origin === origin && isAppPath(url.pathname);
  }
  return (readIndex(state) ?? fallbackIndex) > 0;
}

export function canGoBackInApp(): boolean {
  const navigation = (window as Window & { navigation?: NavigationLike }).navigation;
  return canGoBackFrom(navigation, window.history.state, currentIndex, window.location.origin);
}

// Numbers each history entry the first time the app shows it, for browsers without the Navigation API.
// Rendered once, in the app layout.
export function NavigationHistoryTracker() {
  const pathname = usePathname();
  const lastIndex = useRef<number | null>(null);

  useEffect(() => {
    const state: unknown = window.history.state;
    const known = readIndex(state);
    if (known !== null) {
      lastIndex.current = known;
      currentIndex = known;
      return;
    }
    const next = lastIndex.current === null ? 0 : lastIndex.current + 1;
    lastIndex.current = next;
    currentIndex = next;
    const base = typeof state === "object" && state !== null ? state : {};
    window.history.replaceState({ ...base, [INDEX_KEY]: next }, "");
  }, [pathname]);

  return null;
}

// --- Dialogs and the back gesture ---

interface DialogEntry {
  close: () => void;
}

const openDialogs: DialogEntry[] = [];
let ownBacks = 0;
// The window the listener is on (one per page load; the tests swap in their own).
let listeningOn: Window | null = null;

function onPopState() {
  if (ownBacks > 0) {
    // The pop a dialog's own close asked for.
    ownBacks -= 1;
    return;
  }
  openDialogs.pop()?.close();
}

// Adds a history entry for an open dialog; returns the function that removes it when the dialog
// closes some other way. Exported for the tests.
export function pushDialogEntry(close: () => void): () => void {
  if (listeningOn !== window) {
    window.addEventListener("popstate", onPopState);
    listeningOn = window;
  }
  const entry: DialogEntry = { close };
  const url = window.location.href;
  window.history.pushState(window.history.state, "");
  openDialogs.push(entry);

  return () => {
    const index = openDialogs.indexOf(entry);
    if (index === -1) {
      // Back already removed it.
      return;
    }
    openDialogs.splice(index, 1);
    if (window.location.href === url) {
      ownBacks += 1;
      window.history.back();
    }
  };
}

// Every dialog calls this with its open state and the way it closes (a rule since the owner's UI change
// of 2026-12-01; see context/code-standards.md → Next.js).
export function useCloseOnBack(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    return pushDialogEntry(() => closeRef.current());
  }, [open]);
}
