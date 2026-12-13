import { expect, test, type Locator, type Page } from '@playwright/test';

const SITE_ORIGIN = (process.env.PUBLIC_SITE_URL ?? 'https://rws.workers.dev').replace(/\/+$/, '');

const SITEMAP_ROUTES: Array<{ path: string; root: 'sitemapindex' | 'urlset' }> = [
  { path: '/sitemap.xml', root: 'sitemapindex' },
  { path: '/sitemap-jobs.xml', root: 'urlset' },
  { path: '/sitemap-pages.xml', root: 'urlset' },
  { path: '/sitemap-companies.xml', root: 'urlset' },
  { path: '/sitemap-collections.xml', root: 'urlset' },
];

const PUBLIC_ROUTES = [
  '/',
  '/jobs',
  '/match',
  '/styleguide',
  '/alerts',
  '/how-we-vet',
  '/privacy',
  '/jobs/staff-distributed-systems-engineer-sample',
  '/no-such-page-qa',
];

async function boxHeight(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box, 'expected a visible hit target').not.toBeNull();
  return box!.height;
}

async function selectedBackground(page: Page): Promise<string> {
  return page
    .locator('.job-card.is-selected')
    .evaluate((el) => getComputedStyle(el).backgroundColor);
}

test.describe('QA audit fixes', () => {
  test('every sitemap route returns 200 and a sitemap document', async ({ request }) => {
    for (const route of SITEMAP_ROUTES) {
      const res = await request.get(route.path);
      expect(res.status(), route.path).toBe(200);
      const body = await res.text();
      expect(body, route.path).toContain(`<${route.root}`);
      expect(body, route.path).not.toContain('Something went wrong');
      expect(res.headers()['content-type']).toContain('xml');
    }
  });

  test('public canonicals and og:url use the configured site origin', async ({ request }) => {
    for (const route of PUBLIC_ROUTES) {
      const res = await request.get(route);
      expect([200, 404]).toContain(res.status());
      const html = await res.text();
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      const ogUrl = html.match(/<meta property="og:url" content="([^"]+)"/)?.[1];
      expect(canonical, route).toBeTruthy();
      expect(canonical!.startsWith(SITE_ORIGIN), `${route} canonical ${canonical}`).toBe(true);
      expect(ogUrl, route).toBe(canonical);
    }
  });

  test('selected job card uses a sunken fill at 1440 and no selected card under 1200', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/jobs', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.job-card.is-selected')).toHaveCount(1);
    await expect.poll(() => selectedBackground(page)).toBe('rgb(231, 235, 233)');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.job-card.is-selected')).toHaveCount(0);
  });

  test('Back restores the unfiltered jobs list after a work-type pill', async ({ page }) => {
    await page.goto('/jobs', { waitUntil: 'domcontentloaded' });
    const before = await page.getByTestId('jobs-count').innerText();
    expect(before).toMatch(/of \d+ vetted roles/);

    await page.getByRole('button', { name: 'Part-time', exact: true }).click();
    await expect(page).toHaveURL(/type=part_time/);
    await expect(page.getByTestId('jobs-count')).not.toHaveText(before);

    await page.goBack();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(page.getByTestId('jobs-count')).toHaveText(before);
  });

  test('a slow /api/jobs response shows a static skeleton and aria-busy', async ({ page }) => {
    await page.goto('/jobs', { waitUntil: 'domcontentloaded' });
    await page.route('**/api/jobs**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.continue();
    });

    await page.getByRole('button', { name: 'Part-time', exact: true }).click();
    await expect(page.getByTestId('jobs-skeleton')).toBeVisible();
    await expect(page.locator('.jobs-results-col')).toHaveAttribute('aria-busy', 'true');
    await expect(page.getByTestId('jobs-count')).toHaveAttribute('aria-live', 'polite');
    const skeletonMotion = await page.getByTestId('jobs-skeleton').evaluate((el) => {
      const block = el.querySelector('.jobs-sk-block');
      if (!block) return 'missing';
      return getComputedStyle(block).animationName;
    });
    expect(skeletonMotion === 'none' || skeletonMotion === '').toBe(true);
    await expect(page.getByTestId('jobs-skeleton')).toBeHidden();
    await expect(page.locator('.jobs-results-col')).toHaveAttribute('aria-busy', 'false');
  });

  test('mobile hit targets are at least 44px and the jobs error count is not stale', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/jobs', { waitUntil: 'domcontentloaded' });
    expect(await boxHeight(page.locator('.job-card__title-link').first())).toBeGreaterThanOrEqual(
      44,
    );
    expect(await boxHeight(page.locator('.job-card__company-link').first())).toBeGreaterThanOrEqual(
      44,
    );

    await page.goto('/jobs/staff-distributed-systems-engineer-sample', {
      waitUntil: 'domcontentloaded',
    });
    expect(await boxHeight(page.locator('.breadcrumbs__link').first())).toBeGreaterThanOrEqual(44);
    expect(
      await boxHeight(page.locator('.role-header__company-line a').first()),
    ).toBeGreaterThanOrEqual(44);
    expect(
      await boxHeight(page.getByRole('link', { name: 'Read how our vetting process works' })),
    ).toBeGreaterThanOrEqual(44);
    expect(
      await boxHeight(page.getByRole('link', { name: 'Report an issue with this listing' })),
    ).toBeGreaterThanOrEqual(44);
    const crumbLines = await page.locator('.breadcrumbs__item').evaluateAll((items) =>
      items.map((item, index) => {
        const current = item.querySelector('.breadcrumbs__current');
        return {
          text: item.textContent?.trim() ?? '',
          after: getComputedStyle(item, '::after').content,
          isLast: index === items.length - 1,
          currentRects: current ? current.getClientRects().length : 0,
        };
      }),
    );
    expect(crumbLines.every((line) => !line.text.startsWith('/'))).toBe(true);
    expect(crumbLines.filter((line) => !line.isLast).every((line) => line.after === '"/"')).toBe(
      true,
    );
    expect(crumbLines.at(-1)?.currentRects).toBe(1);

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const rulerRows = page.locator('a.hours-showcase__row');
    await expect(rulerRows).toHaveCount(4);
    const rulerCount = await rulerRows.count();
    for (let i = 0; i < rulerCount; i++) {
      expect(await boxHeight(rulerRows.nth(i))).toBeGreaterThanOrEqual(44);
      expect(
        await boxHeight(page.locator('.hours-showcase__role-link').nth(i)),
      ).toBeGreaterThanOrEqual(44);
    }

    await page.goto('/alerts', { waitUntil: 'domcontentloaded' });
    expect(await boxHeight(page.locator('.check-hit').first())).toBeGreaterThanOrEqual(44);

    await page.goto('/jobs?state=error', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('jobs-count')).toHaveText('Roles could not be loaded');
    await expect(page.getByTestId('jobs-count')).not.toContainText('Showing');
  });

  test('mobile header is one scrolling row, admin tabs scroll, footer omits the styleguide, and HSTS is set for https', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('footer a[href="/styleguide"]')).toHaveCount(0);
    const brandBox = await page.locator('.brand').boundingBox();
    const navBox = await page.locator('.site-nav').boundingBox();
    expect(brandBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(navBox!.y).toBeGreaterThanOrEqual(brandBox!.y + brandBox!.height - 2);
    expect(navBox!.width).toBeGreaterThan(300);
    const navYs = await page
      .locator('.site-nav__link')
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().y));
    expect(navYs.length).toBeGreaterThan(1);
    expect(Math.max(...navYs) - Math.min(...navYs)).toBeLessThan(2);

    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    const spot = page.getByTestId('admin-tab-spot-check');
    const spotBox = await spot.boundingBox();
    expect(spotBox).not.toBeNull();
    expect(spotBox!.x).toBeGreaterThanOrEqual(0);
    expect(spotBox!.x + spotBox!.width).toBeLessThanOrEqual(390);
    const tabsWrap = await page
      .locator('.admin-tabs')
      .evaluate((el) => getComputedStyle(el).flexWrap);
    expect(tabsWrap).toBe('wrap');

    await page.goto('/admin/calibration', { waitUntil: 'domcontentloaded' });
    const bannerBg = await page
      .getByTestId('calibration-gate-banner')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bannerBg).not.toBe('rgb(225, 231, 250)');
    expect(bannerBg).toBe('rgb(251, 252, 251)');

    const https = await page.request.get('/jobs', {
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(https.headers()['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains',
    );
    const http = await page.request.get('/jobs');
    expect(http.headers()['strict-transport-security']).toBeUndefined();
  });
});
