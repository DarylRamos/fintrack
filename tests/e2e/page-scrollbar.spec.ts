import { expect, test } from "@playwright/test";

// The page's scrollbar (components/layout/page-scrollbar.tsx), on a page that needs no account, in a window short enough
// to scroll: hidden at first, shown while scrolling, draggable, then hidden again. Phones keep the browser's own.

test("the scrollbar shows only while scrolling, takes no room, and drags", async ({ page, isMobile }) => {
  test.skip(isMobile, "Phones keep the browser's own scrollbar");
  await page.setViewportSize({ width: 1024, height: 320 });
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const bar = page.locator("[data-slot=page-scrollbar]");
  await expect(bar).toHaveCSS("opacity", "0");
  expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBe(0);

  await page.mouse.move(300, 160);
  await expect(async () => {
    await page.mouse.wheel(0, 60);
    await expect(bar).toHaveCSS("opacity", "1", { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await expect(bar).toHaveCSS("opacity", "0");

  // Dragging the thumb down scrolls the page to its end.
  await page.mouse.wheel(0, -2000);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(bar).toHaveCSS("opacity", "1");
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, 400, { steps: 5 });
  await page.mouse.up();
  const { y, max } = await page.evaluate(() => ({
    y: Math.round(window.scrollY),
    max: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(Math.abs(y - max)).toBeLessThanOrEqual(1);
});
