// Where a breakdown donut's labels go (unit 5.2, owner's change of 2026-12-21): every slice is labelled beside
// the ring, with a line from the slice to its label, so the chart needs no legend. Plain geometry with no
// React, unit-tested on its own; donut-chart.tsx draws the result. Angles follow Recharts' pie: the first slice
// starts at 12 o'clock and the slices run clockwise. Only the drawing numbers (`value`) are used here, to find
// each slice's middle; every text shown comes from the server's exact figures.
// See context/feature-specs/phase-5/5.2-category-and-asset-charts.md and context/ui-context.md → Charts.

// The ring has a fixed size, so the chart can grow taller to fit its labels without the ring changing.
export const OUTER_RADIUS = 74;
export const INNER_RADIUS = 50;
// How far a hovered slice pops out.
export const POP = 4;
// The chart's height when its labels fit; it grows when one side has more labels than fit.
export const BASE_HEIGHT = 240;

// The line: it starts just outside a popped slice, goes out RADIAL_LEG, then sideways to the chart's edge.
const LINE_START = OUTER_RADIUS + POP + 1;
const ELBOW_RADIUS = OUTER_RADIUS + POP + 10;
const EDGE_GAP = 4;
// Space between the ring and a label's text.
const TEXT_GAP = 8;
// The label's text (text-xs, 16px lines): the name above the line, the details below it, on one line
// ("₱200.00 · 95%") or, when that doesn't fit, the amount and the percentage on two. A character of text-xs is
// at most about 6.5px wide.
const LINE_HEIGHT = 16;
const NAME_ABOVE = LINE_HEIGHT + 2;
const DETAILS_GAP = 3;
const CHAR_WIDTH = 6.5;
// Space between two labels on the same side, and kept clear at the chart's top and bottom.
const LABEL_GAP = 6;
const PAD = 4;

export interface LayoutSlice {
  value: number;
  // The details' text on one line, to decide whether it fits.
  details: string;
}

export interface SliceLabel {
  side: "left" | "right";
  // The line: from the slice to the elbow, then along the label to the chart's edge.
  points: readonly (readonly [number, number])[];
  // The line's height, which the name sits above and the details below.
  y: number;
  // The text's box: from `left`, `width` wide.
  left: number;
  width: number;
  oneLine: boolean;
}

export interface DonutLayout {
  height: number;
  cx: number;
  cy: number;
  labels: readonly SliceLabel[];
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

// Each slice's middle, in degrees counter-clockwise from 3 o'clock (Recharts' midAngle).
export function midAngles(values: readonly number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  let start = 90;
  return values.map((value) => {
    const sweep = total > 0 ? (360 * value) / total : 0;
    const mid = start - sweep / 2;
    start -= sweep;
    return mid;
  });
}

interface Placed {
  index: number;
  ideal: number;
  above: number;
  below: number;
  y: number;
}

// Labels on one side, top to bottom: each as near its slice as it can be without touching the next.
function stack(items: Placed[], height: number): void {
  items.sort((a, b) => a.ideal - b.ideal);
  let floor = PAD;
  for (const item of items) {
    item.y = Math.max(item.ideal, floor + item.above);
    floor = item.y + item.below + LABEL_GAP;
  }
  let ceiling = height - PAD;
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i]!;
    item.y = Math.min(item.y, ceiling - item.below);
    ceiling = item.y - item.above - LABEL_GAP;
  }
}

// The room for a label's text between the chart's edge and the ring, for text from `top` to `bottom`: least
// beside the ring's middle, more above and below it.
function roomAt(cx: number, cy: number, top: number, bottom: number): number {
  const nearest = top <= cy && cy <= bottom ? 0 : Math.min(Math.abs(top - cy), Math.abs(bottom - cy));
  const ring = LINE_START - 1;
  const ringHalf = nearest < ring ? Math.sqrt(ring * ring - nearest * nearest) : 0;
  return Math.max(48, cx - EDGE_GAP - ringHalf - TEXT_GAP);
}

function fits(details: string, room: number): boolean {
  return details.length * CHAR_WIDTH <= room;
}

// The label for every slice, for a chart `width` wide. Each label goes on the side its slice's middle is on.
// The details' lines are first decided for the least room (beside the ring's middle), the labels are placed,
// then a label with more room at its height gets its details back on one line, which only makes it shorter.
export function layoutDonut(slices: readonly LayoutSlice[], width: number): DonutLayout {
  const cx = width / 2;
  const least = roomAt(cx, 0, 0, 0);
  const angles = midAngles(slices.map((slice) => slice.value));
  const sides = slices.map((slice, index) => {
    const radians = (angles[index]! * Math.PI) / 180;
    const oneLine = fits(slice.details, least);
    return {
      cos: Math.cos(radians),
      sin: Math.sin(radians),
      oneLine,
      above: NAME_ABOVE,
      below: DETAILS_GAP + LINE_HEIGHT * (oneLine ? 1 : 2),
    };
  });
  // Tall enough for the side with the most labels.
  const need = (right: boolean) =>
    sides
      .filter((side) => side.cos >= 0 === right)
      .reduce((sum, side, index) => sum + side.above + side.below + (index > 0 ? LABEL_GAP : 0), 2 * PAD);
  const height = Math.ceil(Math.max(BASE_HEIGHT, need(true), need(false)));
  const cy = height / 2;

  const placed = sides.map(
    (side, index): Placed => ({ index, ideal: cy - ELBOW_RADIUS * side.sin, above: side.above, below: side.below, y: 0 }),
  );
  stack(
    placed.filter((item) => sides[item.index]!.cos >= 0),
    height,
  );
  stack(
    placed.filter((item) => sides[item.index]!.cos < 0),
    height,
  );

  const labels = sides.map((side, index): SliceLabel => {
    const right = side.cos >= 0;
    const y = placed[index]!.y;
    const room = roomAt(cx, cy, y - side.above, y + side.below);
    const oneLine = side.oneLine || fits(slices[index]!.details, roomAt(cx, cy, y - side.above, y + DETAILS_GAP + 2 * LINE_HEIGHT));
    const startX = cx + LINE_START * side.cos;
    const startY = cy - LINE_START * side.sin;
    // The elbow: on a circle just outside the ring at the label's height, never back toward the ring.
    const dy = y - cy;
    const reach = Math.sqrt(Math.max(0, ELBOW_RADIUS * ELBOW_RADIUS - dy * dy));
    const elbowX = right ? Math.max(cx + reach, startX) : Math.min(cx - reach, startX);
    const endX = right ? width - EDGE_GAP : EDGE_GAP;
    return {
      side: right ? "right" : "left",
      points: [
        [round(startX), round(startY)],
        [round(elbowX), round(y)],
        [round(endX), round(y)],
      ],
      y: round(y),
      left: round(right ? endX - room : endX),
      width: round(room),
      oneLine,
    };
  });
  return { height, cx, cy, labels };
}
