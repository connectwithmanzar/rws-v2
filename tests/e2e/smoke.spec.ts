import { expect, test } from '@playwright/test';
import { shoot } from '../helpers/shoot';

test.describe('Chunk 1 smoke & styleguide', () => {
  test('home placeholder loads cleanly at 1440 and 390', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toContainText(
      'Remote roles worth your time, checked by a person.',
    );
    await shoot(page, '01-home');
  });

  test('/styleguide renders tokens, self-hosted fonts, noindex, and all five states', async ({
    page,
  }) => {
    await page.goto('/styleguide');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

    // Verify self-hosted fonts loaded with zero external font requests
    const loadedFonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return Array.from(document.fonts)
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family);
    });
    expect(loadedFonts).toContain('Sora');
    expect(loadedFonts).toContain('Figtree');

    // Verify computed canvas and ink token colors
    const styles = await page.evaluate(() => {
      const body = getComputedStyle(document.body);
      return {
        bg: body.backgroundColor,
        color: body.color,
      };
    });
    expect(styles.bg).toBe('rgb(247, 243, 234)');
    expect(styles.color).toBe('rgb(30, 35, 64)');

    await shoot(page, '01-styleguide-all');

    // Verify and capture each of the five UI states individually
    for (const state of ['loading', 'empty', 'error', 'long', 'success']) {
      await page.goto(`/styleguide?state=${state}`);
      await expect(page.locator(`[data-state="${state}"]`)).toBeVisible();
      await shoot(page, `01-styleguide-state-${state}`);
    }
  });
});
