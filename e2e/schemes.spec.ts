import { expect, noErrors, test } from './helpers';

test.describe('Схемы', () => {
  for (const [name, viewport] of [['компьютер', { width: 1280, height: 800 }], ['телефон', { width: 375, height: 760 }]] as const) {
    test(`${name}: каждая схема и каждый шаг, узлы не накладываются`, async ({ page, errors }) => {
      await page.setViewportSize(viewport);
      await page.goto('/?lite');
      const section = page.locator('#schemes');
      await section.scrollIntoViewIfNeeded();
      for (const tab of await section.getByRole('group', { name: 'Схема' }).getByRole('button').all()) {
        await tab.click();
        for (const step of await section.locator('.scheme__steps button').all()) {
          await step.click();
          await expect(step).toHaveAttribute('aria-pressed', 'true');
          expect(await section.locator('path.is-lit').count()).toBeGreaterThan(0);
        }
        const bad = await section.locator('.scheme__node').evaluateAll((els) => {
          const r = els.map((e) => e.getBoundingClientRect());
          const over = r.some((a, i) => r.some((b, j) => j > i && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
          return over || els.some((e) => [...e.children].some((c) => (c as HTMLElement).offsetWidth > e.clientWidth || c.scrollWidth > c.clientWidth + 1) || e.scrollHeight > e.clientHeight + 1);
        });
        expect(bad, await tab.innerText()).toBe(false);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      noErrors(errors);
    });
  }
});
