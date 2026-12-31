import { Suspense, type CSSProperties } from "react";

import { AccountArea } from "@/components/app-shell/account-area";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { MobileTopBar } from "@/components/app-shell/mobile-top-bar";
import { NavigationHistoryTracker } from "@/components/app-shell/navigation-history";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider defaultOpen style={{ "--sidebar-width": "15rem" } as CSSProperties}>
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-action px-4 py-2 text-sm font-medium text-on-action focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      {/* Reads the address, which dynamic routes only know at request time, so it sits behind its
          own Suspense and never holds back the shell. */}
      <Suspense fallback={null}>
        <NavigationHistoryTracker />
      </Suspense>
      <AppSidebar />
      {/* SidebarInset renders the <main> landmark, so the skip target is a div inside it. min-w-0 lets
          it shrink beside the sidebar instead of growing to fit long text, so truncated text (such as a
          transaction's description, unit 2.2) truncates and the page never scrolls sideways. Every page
          shares this column: up to 1440px wide with small side margins (owner's request, 2026-12-30: less
          than the 1280px column's; 1536px was too wide on 2026-12-21), with forms and details keeping their own narrower widths. */}
      <SidebarInset className="min-w-0">
        <MobileTopBar />
        <div
          id="main"
          tabIndex={-1}
          className="relative mx-auto w-full max-w-360 px-3 py-6 outline-none md:px-4"
        >
          {/* Rendered here, not in each page's header, so it stays mounted across navigations and
              never shows its skeleton again. One copy for every width: on phones it is fixed at the
              right end of the sticky top bar (h-16, so top-2.5 centres the 44px button; owner's UI
              change of 2026-12-01); from md it is aligned with the page header's first row, which
              leaves room for it. */}
          <div className="fixed top-2.5 right-2 z-30 md:absolute md:top-6 md:right-4">
            <AccountArea />
          </div>
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
