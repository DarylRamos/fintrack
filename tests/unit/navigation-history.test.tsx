import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
  usePathname: () => "/transactions",
}));

import { PageHeader } from "@/components/app-shell/page-header";
import {
  canGoBackFrom,
  isAppPath,
  pushDialogEntry,
  type NavigationLike,
} from "@/components/app-shell/navigation-history";

// The phone Back button and the back gesture on dialogs (owner's UI change of 2026-12-01). See
// context/ui-context.md → Back Button and context/architecture.md → Navigation History.

const ORIGIN = "https://fintrack.example";

function navigation(urls: (string | null)[], index: number): NavigationLike {
  const entries = urls.map((url, i) => ({ index: i, url }));
  return { currentEntry: entries[index] ?? null, entries: () => entries };
}

describe("canGoBackFrom", () => {
  test("with the Navigation API: only when the previous entry is an app page of this site", () => {
    const tx = `${ORIGIN}/transactions/7d444840-9dc0-41c8-8f38-8a7b1e2f4a10`;
    expect(canGoBackFrom(navigation([`${ORIGIN}/transactions`, tx], 1), null, 0, ORIGIN)).toBe(true);
    expect(canGoBackFrom(navigation([`${ORIGIN}/accounts/abc`, tx], 1), null, 0, ORIGIN)).toBe(true);
    // The first page of the tab, a sign-in page, another site, or an unknown address: no.
    expect(canGoBackFrom(navigation([tx], 0), null, 5, ORIGIN)).toBe(false);
    expect(canGoBackFrom(navigation([`${ORIGIN}/sign-in`, tx], 1), null, 0, ORIGIN)).toBe(false);
    expect(canGoBackFrom(navigation([`https://example.com/transactions`, tx], 1), null, 0, ORIGIN)).toBe(false);
    expect(canGoBackFrom(navigation([null, tx], 1), null, 0, ORIGIN)).toBe(false);
  });

  test("without it: the index in the entry's state, else the tracker's", () => {
    expect(canGoBackFrom(undefined, { fintrackIndex: 2, __NA: true }, 0, ORIGIN)).toBe(true);
    expect(canGoBackFrom(undefined, { fintrackIndex: 0 }, 3, ORIGIN)).toBe(false);
    // A Next.js refresh can drop the index; the tracker still knows this page's.
    expect(canGoBackFrom(undefined, { __NA: true }, 1, ORIGIN)).toBe(true);
    expect(canGoBackFrom(undefined, null, 0, ORIGIN)).toBe(false);
  });

  test("app pages are the navigation's sections and the pages under them", () => {
    expect(isAppPath("/dashboard")).toBe(true);
    expect(isAppPath("/transactions/7d444840-9dc0-41c8-8f38-8a7b1e2f4a10")).toBe(true);
    expect(isAppPath("/profile")).toBe(true);
    expect(isAppPath("/sign-in")).toBe(false);
    expect(isAppPath("/transactionsx")).toBe(false);
    expect(isAppPath("/")).toBe(false);
  });
});

// A small stand-in for the browser's history: entries, pushState, and back() that fires popstate
// later, as browsers do.
function fakeBrowser() {
  const entries: { state: unknown; href: string }[] = [{ state: { __NA: true }, href: `${ORIGIN}/transactions` }];
  let index = 0;
  const listeners: (() => void)[] = [];
  const location = { href: entries[0].href, origin: ORIGIN };
  const history = {
    get state() {
      return entries[index].state;
    },
    pushState(state: unknown) {
      entries.splice(index + 1);
      entries.push({ state, href: location.href });
      index += 1;
    },
    replaceState(state: unknown) {
      entries[index] = { ...entries[index], state };
    },
    back() {
      queueMicrotask(() => {
        index -= 1;
        location.href = entries[index].href;
        listeners.forEach((listener) => listener());
      });
    },
  };
  const win = {
    history,
    location,
    addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
  };
  return {
    win,
    get length() {
      return entries.length;
    },
    get index() {
      return index;
    },
    // The person's back gesture.
    goBack: () => history.back(),
    // A navigation to another address (a delete's redirect).
    navigate(href: string) {
      location.href = href;
      entries.splice(index + 1);
      entries.push({ state: { __NA: true }, href });
      index += 1;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("pushDialogEntry", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("Back closes the dialog and leaves the page where it was", async () => {
    const browser = fakeBrowser();
    vi.stubGlobal("window", browser.win);
    const close = vi.fn();
    const release = pushDialogEntry(close);
    expect(browser.index).toBe(1);
    // The entry keeps Next.js's state, so its router restores the same page.
    expect(browser.win.history.state).toEqual({ __NA: true });

    browser.goBack();
    await settle();
    expect(close).toHaveBeenCalledTimes(1);
    expect(browser.index).toBe(0);
    // The dialog then closes; its entry is already gone, so nothing more is popped.
    release();
    await settle();
    expect(browser.index).toBe(0);
  });

  test("closing it another way removes its entry, without closing anything else", async () => {
    const browser = fakeBrowser();
    vi.stubGlobal("window", browser.win);
    const outer = vi.fn();
    const inner = vi.fn();
    const releaseOuter = pushDialogEntry(outer);
    const releaseInner = pushDialogEntry(inner);
    expect(browser.index).toBe(2);

    // New account closes with Cancel: its entry goes, Add transaction stays open.
    releaseInner();
    await settle();
    expect(browser.index).toBe(1);
    expect(outer).not.toHaveBeenCalled();
    expect(inner).not.toHaveBeenCalled();

    // Back then closes Add transaction.
    browser.goBack();
    await settle();
    expect(outer).toHaveBeenCalledTimes(1);
    releaseOuter();
    await settle();
    expect(browser.index).toBe(0);
  });

  test("Back with two dialogs open closes only the top one", async () => {
    const browser = fakeBrowser();
    vi.stubGlobal("window", browser.win);
    const outer = vi.fn();
    const inner = vi.fn();
    pushDialogEntry(outer);
    const releaseInner = pushDialogEntry(inner);

    browser.goBack();
    await settle();
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    releaseInner();
    await settle();
    expect(browser.index).toBe(1);
  });

  test("after a redirect the entry is left alone, so the new page stays", async () => {
    const browser = fakeBrowser();
    vi.stubGlobal("window", browser.win);
    const release = pushDialogEntry(vi.fn());
    browser.navigate(`${ORIGIN}/transactions?done=deleted`);
    release();
    await settle();
    expect(browser.win.location.href).toBe(`${ORIGIN}/transactions?done=deleted`);
    expect(browser.index).toBe(2);
  });
});

describe("PageHeader", () => {
  test("a sub-page shows Back on phones, in place of the breadcrumb", () => {
    const html = renderToStaticMarkup(
      <PageHeader title="Commute" parent={{ title: "Transactions", href: "/transactions" }} />,
    );
    expect(html).toContain('aria-label="Back"');
    expect(html).toMatch(/<button[^>]*aria-label="Back"[^>]*class="[^"]*md:hidden/);
    expect(html).toMatch(/<nav[^>]*class="[^"]*hidden md:block/);
    // The title has the full width on phones; the avatar's room is kept from md.
    expect(html).toContain('class="flex items-start md:pr-14"');
  });

  test("a page from the navigation has no Back button, and its breadcrumb shows from md only", () => {
    const html = renderToStaticMarkup(<PageHeader title="Transactions" />);
    expect(html).not.toContain('aria-label="Back"');
    expect(html).toMatch(/<nav[^>]*class="[^"]*hidden md:block/);
    expect(html).toContain("Home");
  });
});
