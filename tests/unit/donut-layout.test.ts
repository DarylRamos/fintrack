import { describe, expect, test } from "vitest";

import { BASE_HEIGHT, layoutDonut, midAngles, OUTER_RADIUS } from "@/components/dashboard/donut-layout";

// Unit 5.2 (owner's change of 2026-12-21): where the donut's slice labels go. Every slice gets a label beside
// the ring, on its own side, never overlapping another, inside the chart. See context/ui-context.md → Charts.

function slices(values: number[], details = "₱10.00 · 5%") {
  return values.map((value) => ({ value, details }));
}

function boxes(layout: ReturnType<typeof layoutDonut>) {
  // The name's line above the drawn line, the details' one or two lines below it.
  return layout.labels.map((label) => ({
    side: label.side,
    top: label.y - 18,
    bottom: label.y + 3 + (label.oneLine ? 16 : 32),
  }));
}

describe("midAngles", () => {
  test("the first slice starts at 12 o'clock and the slices run clockwise", () => {
    expect(midAngles([1, 1, 1, 1])).toEqual([45, -45, -135, -225]);
    expect(midAngles([1])).toEqual([-90]);
  });
});

describe("layoutDonut", () => {
  test("one label per slice, on the side its slice is on, the text at the chart's edge clear of the ring", () => {
    const layout = layoutDonut(slices([1, 1, 1, 1]), 360);
    expect(layout.height).toBe(BASE_HEIGHT);
    expect(layout.labels.map((label) => label.side)).toEqual(["right", "right", "left", "left"]);
    const [right, , left] = layout.labels;
    expect(right!.left + right!.width).toBe(356);
    expect(left!.left).toBe(4);
    // Each text box stays clear of the ring at its own height.
    for (const label of layout.labels) {
      const dy = Math.min(Math.abs(label.y - 18 - layout.cy), Math.abs(label.y + 19 - layout.cy));
      const ringHalf = dy < OUTER_RADIUS ? Math.sqrt(OUTER_RADIUS ** 2 - dy ** 2) : 0;
      const inner = label.side === "right" ? label.left - layout.cx : layout.cx - (label.left + label.width);
      expect(inner).toBeGreaterThan(ringHalf);
    }
    // The line ends at the chart's edge, at the label's height.
    expect(right!.points.at(-1)).toEqual([356, right!.y]);
    expect(left!.points.at(-1)).toEqual([4, left!.y]);
  });

  test("labels on one side never overlap, and stay inside the chart; the chart grows when they don't fit", () => {
    // One large slice and five small ones beside each other near the top.
    for (const values of [
      [95, 1, 1, 1, 1, 1],
      [60, 10, 10, 10, 5, 5],
      [1, 1, 1, 1, 1, 95],
    ]) {
      const layout = layoutDonut(slices(values, "₱100,000.00 · 100%"), 300);
      for (const side of ["left", "right"]) {
        const mine = boxes(layout)
          .filter((box) => box.side === side)
          .sort((a, b) => a.top - b.top);
        mine.forEach((box, index) => {
          expect(box.top).toBeGreaterThanOrEqual(0);
          expect(box.bottom).toBeLessThanOrEqual(layout.height);
          if (index > 0) {
            expect(box.top).toBeGreaterThanOrEqual(mine[index - 1]!.bottom);
          }
        });
      }
    }
  });

  test("details go on two lines when they don't fit beside the ring; a label below the ring has more room", () => {
    // Two equal slices: their labels sit beside the ring's middle, where the room is least.
    expect(layoutDonut(slices([1, 1], "₱100,000.00 · 100%"), 300).labels.map((label) => label.oneLine)).toEqual([false, false]);
    expect(layoutDonut(slices([1, 1], "₱10 · 5%"), 300).labels.map((label) => label.oneLine)).toEqual([true, true]);
    // One slice: its label sits below the ring, with room for the details on one line and a wider box.
    const below = layoutDonut(slices([1], "₱10,000.00 · 100%"), 340).labels[0]!;
    expect(layoutDonut(slices([1, 1], "₱10,000.00 · 100%"), 340).labels[0]!.oneLine).toBe(false);
    expect(below.oneLine).toBe(true);
    expect(below.width).toBeGreaterThan(layoutDonut(slices([1, 1]), 340).labels[0]!.width);
  });
});
