// A small warning triangle, 11px wide and high, its point at (x, top): the budgets chart's over sign (unit 6.5).
export function chartWarningPath(x: number, top: number): string {
  return `M${x} ${top}l5.5 10.5h-11z`;
}
