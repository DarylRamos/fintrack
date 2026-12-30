import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { BreakdownCard, type BreakdownCardProps } from "@/components/dashboard/breakdown-card";
import { buildSlices, type BreakdownItem } from "@/lib/dashboard/breakdown";

// Unit 5.2: a breakdown card's markup. Render tests use react-dom/server in Vitest's node environment
// (code-standards.md); the ring itself is Recharts' and is checked in the browser (tests/e2e/dashboard.spec.ts).
// See context/feature-specs/phase-5/5.2-category-and-asset-charts.md, Slices and labels.

const NBSP = " ";

function item(key: string, name: string, exact: string, href: string | null, others = false): BreakdownItem {
  return { key, name, exact, href, others };
}

const SLICES = buildSlices(
  [
    item("c1", "Food", "1310", "/transactions?type=expense&category=c1"),
    item("c2", "Rent", "1500", "/transactions?type=expense&category=c2"),
    item("none", "Others", "308.45", null, true),
  ],
  "SGD",
);

function render(overrides: Partial<BreakdownCardProps> = {}): string {
  return renderToStaticMarkup(
    <BreakdownCard
      id="breakdown-expense"
      title="Expenses by category"
      subtitle="1 – 16 Dec 2026"
      currency="SGD"
      body={{
        kind: "chart",
        slices: SLICES,
        centreValue: `SGD${NBSP}3,118.45`,
        linkAction: "View transactions.",
      }}
      notes={[null]}
      {...overrides}
    />,
  );
}

describe("BreakdownCard", () => {
  test("the title, the range, and the chart's accessible summary", () => {
    const html = render();
    expect(html).toContain('<h3 id="breakdown-expense" class="text-sm font-semibold text-ink">Expenses by category</h3>');
    expect(html).toContain('aria-labelledby="breakdown-expense"');
    expect(html).toContain(">1 – 16 Dec 2026</p>");
    expect(html).toContain(`aria-label="Expenses by category, SGD${NBSP}3,118.45 in total: Rent 48%, Food 42%, Others 10%."`);
  });

  test("a category's bars: every slice in order, its figures in words, its length its share; Others doesn't link", () => {
    const html = render({ body: { kind: "bars", type: "expense", slices: SLICES, linkAction: "View transactions." } });
    expect(html).not.toContain("<figure");
    const list = html.slice(html.indexOf("<ul"));
    expect(list.match(/<li /g)?.length).toBe(3);
    expect(list.indexOf(">Rent<")).toBeLessThan(list.indexOf(">Food<"));
    expect(list.indexOf(">Food<")).toBeLessThan(list.indexOf(">Others<"));
    expect(list).toMatch(new RegExp(`SGD${NBSP}1,500\\.00<span class="[^"]*">48%</span>`));
    expect(list).toContain(`<a aria-label="Rent, SGD${NBSP}1,500.00, 48%. View transactions." title="Rent" class="`);
    expect(list).toContain('href="/transactions?type=expense&amp;category=c2"');
    expect(list.match(/<a /g)?.length).toBe(2);
    const widths = [...list.matchAll(/data-slot="category-bar" class="([^"]*)" style="width:([\d.]+)%"/g)];
    expect(widths.map((match) => Math.round(Number(match[2])))).toEqual([48, 42, 10]);
    expect(widths[0]![1]).toContain("bg-chart-expenses");
    expect(widths[2]![1]).toContain("bg-chart-secondary");
    const income = render({ body: { kind: "bars", type: "income", slices: SLICES, linkAction: "View transactions." } });
    expect(income).toContain("bg-chart-income");
  });

  test("a chart has no list under it: the slices' labels are drawn beside the ring once the browser knows its width", () => {
    const html = render();
    expect(html).toContain("<figure");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("ECB");
  });

  test("a message instead of the chart, and the notes", () => {
    const html = render({ body: { kind: "message", text: "No expenses this month." }, notes: ["Leaves out 3 entries with no exchange rate.", null] });
    expect(html).not.toContain("<figure");
    expect(html).not.toContain("<table");
    expect(html).toContain('<p class="text-sm text-ink-muted">No expenses this month.</p>');
    expect(html).toContain(">Leaves out 3 entries with no exchange rate.</p>");
  });

  test("Assets: As of today, the summary, the owing note; no range line when there is none", () => {
    const slices = buildSlices([item("a1", "Bank", "7153", "/accounts/a1"), item("a2", "Wallet", "250", "/accounts/a2")], "SGD");
    const html = render({
      id: "breakdown-assets",
      title: "Assets by account",
      subtitle: "As of today",
      body: { kind: "chart", slices, centreValue: `SGD${NBSP}7,403.00`, linkAction: "View account." },
      notes: [null, "Doesn't count 1 account that owes SGD 340.00.", null],
    });
    expect(html).toContain(">As of today</p>");
    expect(html).toContain(`aria-label="Assets by account, SGD${NBSP}7,403.00 in total: Bank 97%, Wallet 3%."`);
    expect(html).toContain(">Doesn&#x27;t count 1 account that owes SGD 340.00.</p>");
    expect(render({ subtitle: null })).not.toContain('<p class="text-xs text-ink-muted tabular-nums">');
  });
});
