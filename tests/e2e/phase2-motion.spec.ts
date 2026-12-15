import { expect, test } from '@playwright/test';

test.describe('Origami Play motion', () => {
  test('points the guide at the search box and keeps the concept honest', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('/');
    const guide = page.locator('[data-char]');
    await expect(guide).toHaveAttribute('data-state', 'idle');
    await page.locator('.search').hover();
    await expect(guide).toHaveAttribute('data-state', 'point');
    await expect(
      page.getByText('This is a scripted concept, no AI runs on this page.'),
    ).toBeVisible();
    await expect(
      page.getByText('This day is a sample, not a promise.', { exact: true }),
    ).toBeVisible();
    await expect(page.locator('a[href*="/referral-programs"]')).toHaveCount(0);
    expect(errors.filter((line) => !line.includes('character.riv'))).toEqual([]);
  });

  test('does not scrub the day story when motion is reduced', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('[data-day]')).not.toHaveClass(/scrub/);
    const logo = page.locator('.rwsA-dot');
    if ((await logo.count()) > 0) {
      const animation = await logo.first().evaluate((el) => getComputedStyle(el).animationName);
      expect(animation === 'none' || animation === '').toBe(true);
    }
  });

  test('keeps marketing pages inside the viewport', async ({ page }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/', '/how-we-vet']) {
        await page.goto(path);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(overflow, `${path} at ${width}`).toBe(false);
      }
    }
  });
});
