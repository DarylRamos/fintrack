"use client";

import { useEffect, useState, type RefObject } from "react";

// Shared by the dashboard's charts (the donut, unit 5.2; the trend, unit 5.3).
// The element's width, or 0 while it has no size. Recharts warns ("The width(0) and height(0) of chart should
// be greater than 0") whenever its container measures 0x0: the page hidden for a moment (a browser's device
// toolbar switching views) or the dashboard kept hidden by Next.js after leaving it. The chart is drawn only
// while its box has a size, so Recharts never measures zero. Null until measured, so the server and the first
// paint draw the ring (the labels come once the width is known).
export function useWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        const { width: w, height: h } = entry.contentRect;
        setWidth(w > 0 && h > 0 ? w : 0);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}
