"use client";

import { useEffect, useRef, type PointerEvent } from "react";

// The page's scrollbar (owner's request, 2026-12-30): a thumb with no track and no arrows, shown only while the page
// scrolls (or the thumb is hovered or dragged). It floats over the page and takes no room, so a long page and a short one
// have the same margins and side panels reach the screen's edge. app/globals.css hides the browser's own bar only where
// this one shows (a mouse, scripts on, no forced colours): phones keep theirs, which already works this way. Scrolling
// itself stays the browser's; this only draws, so it is hidden from screen readers. Sizes are written straight to the
// element, so scrolling never re-renders. Boxes that scroll inside the page keep the browser's own thin bar, which
// globals.css shows only on the box marked here with data-scrolling.

const MIN_THUMB = 40;
const HIDE_AFTER_MS = 900;

// How far the page and the thumb can travel, in pixels.
function measure() {
  const { scrollHeight, clientHeight } = document.documentElement;
  const thumb = Math.max(MIN_THUMB, (clientHeight * clientHeight) / scrollHeight);
  return { page: scrollHeight - clientHeight, thumb, travel: clientHeight - thumb };
}

export function PageScrollbar() {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointerY: number; scrollY: number } | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    function hideSoon() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const bar = ref.current;
        if (bar === null) {
          return;
        }
        if (drag.current !== null || bar.matches(":hover")) {
          hideSoon();
        } else {
          delete bar.dataset.shown;
        }
      }, HIDE_AFTER_MS);
    }
    function show() {
      const bar = ref.current;
      const { page, thumb, travel } = measure();
      if (bar === null || page <= 0) {
        return;
      }
      const share = Math.min(Math.max(window.scrollY / page, 0), 1);
      bar.style.height = `${thumb}px`;
      bar.style.transform = `translateY(${share * travel}px)`;
      bar.dataset.shown = "";
      hideSoon();
    }
    const boxes = new Map<HTMLElement, number>();
    // Captured, because an element's scroll event doesn't bubble.
    function onScroll(event: Event) {
      const box = event.target;
      if (!(box instanceof HTMLElement)) {
        show();
        return;
      }
      window.clearTimeout(boxes.get(box));
      box.dataset.scrolling = "";
      boxes.set(
        box,
        window.setTimeout(() => {
          delete box.dataset.scrolling;
          boxes.delete(box);
        }, HIDE_AFTER_MS),
      );
    }
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.clearTimeout(timer);
      for (const [box, boxTimer] of boxes) {
        window.clearTimeout(boxTimer);
        delete box.dataset.scrolling;
      }
    };
  }, []);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return;
    }
    // No text selection while dragging.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerY: event.clientY, scrollY: window.scrollY };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const { page, travel } = measure();
    if (drag.current === null || travel <= 0) {
      return;
    }
    const top = drag.current.scrollY + ((event.clientY - drag.current.pointerY) * page) / travel;
    window.scrollTo({ top, behavior: "instant" });
  }
  function onDragEnd() {
    drag.current = null;
  }

  return (
    <div
      ref={ref}
      data-slot="page-scrollbar"
      aria-hidden="true"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
      className="page-scrollbar group fixed top-0 right-0 z-40 w-3 touch-none py-0.5 pr-0.5 pl-1 opacity-0 transition-opacity duration-200 pointer-events-none data-shown:pointer-events-auto data-shown:opacity-100 motion-reduce:transition-none print:hidden"
    >
      <div className="h-full rounded-full bg-ink-muted/60 group-hover:bg-ink-muted group-active:bg-ink-muted" />
    </div>
  );
}
