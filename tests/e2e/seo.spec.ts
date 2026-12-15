import { expect, test } from '@playwright/test';
import { shoot } from '../helpers/shoot';

const BANNED_SCHEMA_WORD = 'Job' + 'Posting';

test.describe('Chunk 9 Role pages, Company pages, Programmatic SEO, Sitemap, Legal & Report', () => {
  test('enforces unique titles/canonicals, 410/404 statuses, no JobPosting, valid JSON-LD, and sitemaps', async ({
    page,
  }) => {
    const routesToCrawl = [
      '/jobs',
      '/jobs/staff-distributed-systems-engineer-sample',
      '/companies/sample-co-1',
      '/remote-full-time-jobs',
      '/remote-jobs/software-engineering',
      '/remote-jobs/operations-admin',
      '/remote-jobs-for/india',
      '/privacy',
      '/terms',
      '/affiliate-disclosure',
      '/how-we-make-money',
      '/report?job=70000000-0000-4000-8000-000000000001',
    ];

    const seenTitles = new Set<string>();
    const seenCanonicals = new Set<string>();

    for (const route of routesToCrawl) {
      const res = await page.goto(route);
      expect(res?.status(), `Expected HTTP 200 for ${route}`).toBe(200);

      const html = await page.content();
      expect(html).not.toContain(BANNED_SCHEMA_WORD);

      const title = (await page.title()).trim();
      expect(title.length).toBeGreaterThan(5);
      expect(seenTitles.has(title), `Duplicate title on ${route}: ${title}`).toBe(false);
      seenTitles.add(title);

      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(canonical).toBeTruthy();
      expect(seenCanonicals.has(canonical!), `Duplicate canonical on ${route}: ${canonical}`).toBe(
        false,
      );
      seenCanonicals.add(canonical!);

      // Every structured data block must be valid JSON and omit JobPosting
      const ldTexts = await page.locator('script[type="application/ld+json"]').allInnerTexts();
      expect(ldTexts.length).toBeGreaterThan(0);
      for (const raw of ldTexts) {
        const parsed = JSON.parse(raw) as { '@type'?: string };
        expect(['Organization', 'WebSite', 'BreadcrumbList', 'ItemList']).toContain(
          parsed['@type'],
        );
      }
    }

    // Category with < 3 live roles + DRAFT intro must be noindex and excluded from sitemaps
    await page.goto('/remote-jobs/operations-admin');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');

    // Country ISO code redirects 301 to canonical country slug
    const isoRedirect = await page.request.get('/remote-jobs-for/in', { maxRedirects: 0 });
    expect(isoRedirect.status()).toBe(301);
    expect(isoRedirect.headers()['location']).toMatch(/\/remote-jobs-for\/india$/);

    // Expired/withdrawn role -> HTTP 410 with similar live roles
    const goneRes = await page.goto('/jobs/expired-frontend-platform-engineer-sample');
    expect(goneRes?.status()).toBe(410);
    await expect(page.locator('[data-state="gone"]')).toBeVisible();
    await expect(page.locator('.similar-card').first()).toBeVisible();

    // Unknown slug -> HTTP 404
    const missingRes = await page.goto('/jobs/unknown-role-does-not-exist');
    expect(missingRes?.status()).toBe(404);
    await expect(page.locator('[data-state="missing"]')).toBeVisible();

    // Sitemap, robots.txt & static OG image checks
    const robotsRes = await page.request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain('Sitemap:');

    const sitemapRes = await page.request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapIndexXml = await sitemapRes.text();
    expect(sitemapIndexXml).toContain('/sitemap-jobs.xml');
    expect(sitemapIndexXml).not.toContain('/sitemap-collections.xml');

    const pagesMap = await (await page.request.get('/sitemap-pages.xml')).text();
    expect(pagesMap).toContain('/how-we-vet');
    expect(pagesMap).not.toContain('/referral-programs');

    const jobsMap = await (await page.request.get('/sitemap-jobs.xml')).text();
    expect(jobsMap).toContain('/jobs/staff-distributed-systems-engineer-sample');
    expect(jobsMap).not.toContain('expired-frontend-platform-engineer-sample');

    const ogImgRes = await page.request.get('/og-default.png');
    expect(ogImgRes.status()).toBe(200);
    expect(ogImgRes.headers()['content-type']).toContain('image/png');

    // /privacy names every infrastructure processor and Draft notice
    await page.goto('/privacy');
    const privacyText = await page.locator('main').innerText();
    for (const processor of ['Cloudflare', 'Neon', 'Resend', 'GitHub', 'Google', 'Telegram']) {
      expect(privacyText).toContain(processor);
    }
    await expect(page.locator('.draft-notice')).toContainText('Draft: needs legal review');

    // Report submission end-to-end
    await page.goto('/report?job=70000000-0000-4000-8000-000000000001');
    await page.getByLabel('Additional details (optional)').fill('Verified test report submission.');
    await page.getByRole('button', { name: 'Submit listing report' }).click();
    await expect(page.getByRole('status')).toContainText('Thank you. Your report has been logged');
  });

  test('captures 1440 and 390 screenshots across role, company, SEO, legal, and 5 report states with axe clean', async ({
    page,
  }) => {
    const pages: Array<{ url: string; name: string }> = [
      { url: '/jobs/staff-distributed-systems-engineer-sample', name: '09-role-live' },
      { url: '/jobs/expired-frontend-platform-engineer-sample', name: '09-role-gone-410' },
      { url: '/companies/sample-co-1', name: '09-company-profile' },
      { url: '/remote-jobs/software-engineering', name: '09-programmatic-category' },
      { url: '/remote-jobs/operations-admin', name: '09-programmatic-noindex' },
      { url: '/privacy', name: '09-privacy' },
    ];

    for (const item of pages) {
      await page.goto(item.url);
      await shoot(page, item.name);
    }

    for (const state of ['loading', 'empty', 'error', 'long', 'success'] as const) {
      await page.goto(`/report?state=${state}`);
      await expect(page.locator(`[data-state="${state}"]`).first()).toBeVisible();
      await shoot(page, `09-report-state-${state}`);
    }
  });
});
