import { expect, test } from '@playwright/test';
import { shoot } from '../helpers/shoot';

test.describe('Chunk 8 /jobs search, filters, /api/jobs, and /go/[id]', () => {
  test('renders SSR jobs list, filters via /api/jobs, preserves noindex rules, and validates /go/[id]', async ({
    page,
  }) => {
    // Clean /jobs has no noindex meta tag
    await page.goto('/jobs');
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page.getByTestId('jobs-count')).toContainText('Showing 1–20 of 25 vetted roles');
    await expect(page.locator('link[rel="next"]')).toHaveAttribute('href', /page=2/);

    // Mobile header nav stays on one horizontally scrolling row
    await page.setViewportSize({ width: 390, height: 844 });
    const navLinks = page.locator('.site-nav__link');
    const navCount = await navLinks.count();
    expect(navCount).toBe(5);
    const firstBox = await navLinks.first().boundingBox();
    expect(firstBox).not.toBeNull();
    for (let i = 1; i < navCount; i++) {
      const box = await navLinks.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(Math.abs(box!.y - firstBox!.y)).toBeLessThan(2);
    }
    const navScrolls = await page.locator('.site-nav').evaluate((el) => {
      return el.scrollWidth > el.clientWidth + 1;
    });
    expect(navScrolls).toBe(true);

    // Return to desktop to interact with sidebar filter & /api/jobs
    await page.setViewportSize({ width: 1440, height: 900 });
    const apiPromise = page.waitForResponse(
      (res) => res.url().includes('/api/jobs') && res.url().includes('type=ai_training'),
    );
    await page.getByRole('button', { name: 'AI training', exact: true }).click();
    const apiRes = await apiPromise;
    expect(apiRes.status()).toBe(200);
    expect(apiRes.headers()['cache-control']).toContain('max-age=60');
    await expect(page).toHaveURL(/type=ai_training/);
    await expect(page.getByTestId('jobs-count')).not.toContainText('Showing 1–20 of 25');

    // Filtered URL SSR carries noindex, follow + canonical to /jobs
    await page.goto('/jobs?type=ai_training&country=US');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/jobs$/);

    // Unknown/bad /go/{id} returns 404; valid ID returns 302 redirect (without following external host)
    const badGo = await page.request.get('/go/not-a-uuid');
    expect(badGo.status()).toBe(404);

    const firstJobId = await page.locator('.job-card').first().getAttribute('data-job-id');
    expect(firstJobId).toBeTruthy();
    const okGo = await page.request.get(`/go/${firstJobId}`, { maxRedirects: 0 });
    expect(okGo.status()).toBe(302);
    expect(okGo.headers()['location']).toMatch(/^https:\/\//);

    // Invalid query params drop gracefully and never 500
    const badQueryRes = await page.goto('/jobs?country=ZZZ&posted=999&page=abc&sort=bad');
    expect(badQueryRes?.status()).toBe(200);
    await expect(page.getByTestId('jobs-count')).toContainText('25 vetted roles');
  });

  test('captures 1440 and 390 screenshots of /jobs in all five UI states with axe clean', async ({
    page,
  }) => {
    for (const state of ['loading', 'empty', 'error', 'long', 'success'] as const) {
      await page.goto(`/jobs?state=${state}`);
      await expect(page.locator(`[data-state="${state}"]`).first()).toBeVisible();
      if (state === 'empty') {
        await expect(page.locator('[data-state="empty"]')).toContainText(
          'No roles match these filters',
        );
      }
      await shoot(page, `08-jobs-state-${state}`);
    }
  });
});
