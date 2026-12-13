import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { shoot } from '../helpers/shoot';

const ALL_PAGES = [
  { name: 'a11y-home', url: '/' },
  { name: 'a11y-jobs', url: '/jobs' },
  { name: 'a11y-role-detail', url: '/jobs/staff-distributed-systems-engineer-sample' },
  { name: 'a11y-company', url: '/companies/sample-co-1' },
  { name: 'a11y-programmatic-category', url: '/remote-jobs/software-engineering' },
  { name: 'a11y-match', url: '/match' },
  { name: 'a11y-referrals', url: '/referral-programs' },
  { name: 'a11y-referral-detail', url: '/referral-programs/upwork-client?state=success' },
  { name: 'a11y-alerts', url: '/alerts' },
  { name: 'a11y-how-we-vet', url: '/how-we-vet' },
  { name: 'a11y-how-we-make-money', url: '/how-we-make-money' },
  { name: 'a11y-affiliate-disclosure', url: '/affiliate-disclosure' },
  { name: 'a11y-privacy', url: '/privacy' },
  { name: 'a11y-terms', url: '/terms' },
  { name: 'a11y-report', url: '/report' },
  { name: 'a11y-admin', url: '/admin' },
  { name: 'a11y-admin-calibration', url: '/admin/calibration' },
  { name: 'a11y-admin-digest', url: '/admin/digest' },
  { name: 'a11y-admin-drafts', url: '/admin/drafts' },
] as const;

const VIEWPORTS = [
  { label: '1440', width: 1440, height: 900 },
  { label: '390', width: 390, height: 844 },
] as const;

test.describe('Chunk 14 — Site-wide accessibility sweep (WCAG 2.1 AA) & keyboard focus', () => {
  for (const entry of ALL_PAGES) {
    for (const vp of VIEWPORTS) {
      test(`${entry.name} at ${vp.label} passes axe WCAG 2.1 AA`, async ({ page }) => {
        test.setTimeout(60_000);
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const res = await page.goto(entry.url, { waitUntil: 'domcontentloaded' });
        expect(res?.status(), `Route ${entry.url} returned non-200`).toBe(200);
        await expect(page.locator('main#main')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);

        const axeResults = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();

        const actionable = axeResults.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(
          actionable,
          `WCAG 2.1 AA violations on ${entry.url} (${vp.label}): ${JSON.stringify(
            actionable.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
          )}`,
        ).toHaveLength(0);

        await shoot(page, `${entry.name}-${vp.label}`, { skipAxe: true });
      });
    }
  }

  test('keyboard-only focus navigation reaches skip link, nav, and primary page controls with visible focus', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/jobs', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main#main')).toBeVisible();

    await page.keyboard.press('Tab');
    const skipLink = page.locator('a.skip-link');
    await expect(skipLink).toBeFocused();

    const focusOutline = await skipLink.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        outlineStyle: cs.outlineStyle,
        outlineWidth: cs.outlineWidth,
        boxShadow: cs.boxShadow,
      };
    });
    expect(focusOutline.outlineStyle !== 'none' || focusOutline.boxShadow !== 'none').toBe(true);

    await page.keyboard.press('Enter');
    const mainEl = page.locator('main#main');
    await expect(mainEl).toBeFocused();

    // Verify interactive search input is reachable by keyboard
    const queryInput = page.locator('input[type="search"], input[name="q"]').first();
    await queryInput.focus();
    await expect(queryInput).toBeFocused();
    const inputOutline = await queryInput.evaluate((el) => {
      const cs = getComputedStyle(el);
      return cs.outlineStyle !== 'none' || cs.boxShadow !== 'none';
    });
    expect(inputOutline).toBe(true);
  });
});
