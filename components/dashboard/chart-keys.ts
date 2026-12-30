// The keyboard of the dashboard's charts with buckets along the x-axis (the trend, unit 5.3; the budgets, unit 6.5): Left
// and Right move (Home and End to the first and last), Escape hides. `start` is where the first arrow lands. Undefined
// for any other key.
export function nextIndex(
  key: string,
  current: number | null,
  count: number,
  start = count - 1,
): number | null | undefined {
  const last = count - 1;
  switch (key) {
    case "ArrowRight":
      return current === null ? start : Math.min(current + 1, last);
    case "ArrowLeft":
      return current === null ? start : Math.max(current - 1, 0);
    case "Home":
      return 0;
    case "End":
      return last;
    case "Escape":
      return null;
    default:
      return undefined;
  }
}
