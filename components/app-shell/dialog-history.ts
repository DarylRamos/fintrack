// The browser history entries behind open dialogs (owner's UI change of 2026-12-01): see
// navigation-history.tsx, whose `useCloseOnBack` is what dialogs call, and context/architecture.md →
// Navigation History. Apart from it so `instrumentation-client.ts` loads nothing else.

interface DialogEntry {
  close: () => void;
  // The page's address and state as the dialog last changed them, for a dialog that changes its own
  // page's address while open (the history's filters); null for every other dialog.
  kept: { href: string; state: unknown } | null;
}

const openDialogs: DialogEntry[] = [];
// Dialogs closed some other way than Back, whose `history.back()` hasn't landed yet.
const ownPops: DialogEntry[] = [];
// The window the listener is on (one per page load; the tests swap in their own).
let listeningOn: Window | null = null;

function pathOf(href: string): string {
  return new URL(href).pathname;
}

function onPopState(event: PopStateEvent) {
  // The pop a dialog's own close asked for, or else the person's Back.
  const own = ownPops.shift();
  const entry = own ?? openDialogs.pop();
  if (!entry) {
    return;
  }
  if (entry.kept && pathOf(window.location.href) === pathOf(entry.kept.href)) {
    // The entry underneath still has the address from before the dialog opened. It takes the current one
    // instead, and Next.js's router never sees the pop, so the page stays as the dialog left it.
    event.stopImmediatePropagation();
    window.history.replaceState(entry.kept.state, "", entry.kept.href);
  }
  if (!own) {
    entry.close();
  }
}

// Starts the one popstate listener. `instrumentation-client.ts` calls it before Next.js's router starts:
// browsers may run a window's popstate listeners in the order they were added (Chromium does, whatever
// their `capture`), and a kept address only works ahead of the router's.
export function listenForBack() {
  if (listeningOn !== window) {
    window.addEventListener("popstate", onPopState);
    listeningOn = window;
  }
}

// Remembers the page's current address for a dialog that keeps it. Exported for the tests.
export function noteKeptAddress() {
  for (const entry of [...openDialogs, ...ownPops]) {
    if (entry.kept && pathOf(window.location.href) === pathOf(entry.kept.href)) {
      entry.kept = { href: window.location.href, state: window.history.state };
    }
  }
}

// Adds a history entry for an open dialog; returns the function that removes it when the dialog
// closes some other way. Exported for the tests.
export function pushDialogEntry(close: () => void, { keepAddress = false } = {}): () => void {
  listenForBack();
  const url = window.location.href;
  window.history.pushState(window.history.state, "");
  const entry: DialogEntry = { close, kept: keepAddress ? { href: url, state: window.history.state } : null };
  openDialogs.push(entry);

  return () => {
    const index = openDialogs.indexOf(entry);
    if (index === -1) {
      // Back already removed it.
      return;
    }
    openDialogs.splice(index, 1);
    const here = window.location.href;
    if (keepAddress ? pathOf(here) === pathOf(url) : here === url) {
      ownPops.push(entry);
      window.history.back();
    }
  };
}
