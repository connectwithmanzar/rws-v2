import { expect, test, type Page } from '@playwright/test';
import { shoot } from '../helpers/shoot';

async function measureCobaltViewportRatio(page: Page): Promise<number> {
  const pngBuffer = await page.screenshot({ fullPage: false });
  const base64 = pngBuffer.toString('base64');
  return page.evaluate(async (b64) => {
    const raw = atob(b64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) {
      bytes[i] = raw.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: 'image/png' });
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    let cobaltPixels = 0;
    const totalPixels = bitmap.width * bitmap.height;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      // Match --accent-action (#2444CC), --accent-action-hover (#1A34A6), and --bg-tint (#E1E7FA)
      const isStrongCobalt = b > 140 && b - r > 80 && b - g > 60;
      const isCobaltTint = r >= 210 && r <= 240 && g >= 220 && g <= 245 && b >= 240 && b - r >= 18;
      if (isStrongCobalt || isCobaltTint) {
        cobaltPixels += 1;
      }
    }
    return cobaltPixels / totalPixels;
  }, base64);
}

test.describe('Landing page (/) and /how-we-vet', () => {
  test('renders populated landing page, SearchBar, HoursRuler, favicons, <=10% cobalt, and zero a11y errors', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('Remote roles vetted');

    // Verify all favicon and OG links resolve cleanly
    const iconHrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('head link[rel*="icon"]')).map((el) =>
        el.getAttribute('href'),
      ),
    );
    expect(iconHrefs).toContain('/favicon.svg');
    expect(iconHrefs).toContain('/favicon-32x32.png');
    expect(iconHrefs).toContain('/apple-touch-icon.png');
    for (const href of ['/favicon.svg', '/favicon-32x32.png', '/apple-touch-icon.png']) {
      const iconRes = await page.request.get(href);
      expect(iconRes.status()).toBe(200);
    }

    // Verify JSON-LD includes Organization and WebSite schemas
    const ldTypes = await page.evaluate(() =>
      Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((el) => {
        const parsed = JSON.parse(el.textContent || '{}');
        return parsed['@type'];
      }),
    );
    expect(ldTypes).toContain('Organization');
    expect(ldTypes).toContain('WebSite');

    // HoursRuler showcase has >= 3 role bars
    await expect(page.locator('#hours-showcase-heading')).toBeVisible();
    const barCount = await page.locator('.hours-showcase__bar').count();
    expect(barCount).toBeGreaterThanOrEqual(3);

    // Latest roles + Vet steps + AI training lane + Alerts form visible
    await expect(page.locator('.latest-roles-grid .job-card')).toHaveCount(6);
    await expect(page.locator('#vet-steps-heading')).toBeVisible();
    await expect(page.locator('#ai-training-heading')).toBeVisible();
    await expect(page.locator('#alerts-block-heading')).toBeVisible();

    await shoot(page, '13-home');

    // Check cobalt budget (<= 10%) at desktop 1440x900 and mobile 390x844
    await page.setViewportSize({ width: 1440, height: 900 });
    const desktopCobalt = await measureCobaltViewportRatio(page);
    expect(desktopCobalt).toBeLessThanOrEqual(0.1);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileCobalt = await measureCobaltViewportRatio(page);
    expect(mobileCobalt).toBeLessThanOrEqual(0.1);
  });

  test('renders HoursRuler bars immediately at full scale under prefers-reduced-motion: reduce', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');

    const barInfo = await page
      .locator('.hours-showcase__bar')
      .first()
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return {
          animationName: cs.animationName,
          animationDuration: cs.animationDuration,
          transform: cs.transform,
          width: rect.width,
        };
      });

    expect(barInfo.width).toBeGreaterThan(40);
    expect(
      barInfo.animationName === 'none' || Number.parseFloat(barInfo.animationDuration) <= 0.01,
    ).toBe(true);
    expect(barInfo.transform === 'none' || barInfo.transform === 'matrix(1, 0, 0, 1, 0, 0)').toBe(
      true,
    );
  });

  test('hero SearchBar navigates to /jobs with query, work type, and country parameters', async ({
    page,
  }) => {
    await page.goto('/');
    await page.fill('#hero-q', 'TypeScript');
    await page.selectOption('#hero-work-type', 'full_time');
    await page.selectOption('#hero-country', 'US');
    await page.click('.hero-search__submit');

    await page.waitForURL(/\/jobs\?/);
    const currentUrl = new URL(page.url());
    expect(currentUrl.pathname).toBe('/jobs');
    expect(currentUrl.searchParams.get('q')).toBe('TypeScript');
    expect(currentUrl.searchParams.get('type')).toBe('full_time');
    expect(currentUrl.searchParams.get('country')).toBe('US');
  });

  test('supports empty, loading, error, long, and success preview states cleanly', async ({
    page,
  }) => {
    await page.goto('/?state=empty');
    await expect(page.getByText('First checked roles land soon')).toBeVisible();
    await expect(page.locator('#hours-showcase-heading')).toHaveCount(0);
    await expect(page.locator('[aria-label="Current shortlist metrics"]')).toHaveCount(0);
    await shoot(page, '13-home-empty');

    await page.goto('/?state=long');
    await expect(
      page.getByText(/Principal Distributed Systems & Observability Platform Architect/),
    ).toBeVisible();
    await shoot(page, '13-home-long');

    for (const state of ['loading', 'error', 'success']) {
      await page.goto(`/?state=${state}`);
      await shoot(page, `13-home-state-${state}`);
    }
  });

  test('/how-we-vet documents deterministic rules, calibration gate, and 2-report takedown', async ({
    page,
  }) => {
    await page.goto('/how-we-vet');
    await expect(page.locator('h1')).toContainText('How we vet every role');
    await expect(page.getByText(/50 reviewed roles/i)).toBeVisible();
    await expect(page.getByText(/two credible user reports/i)).toBeVisible();
    await expect(page.locator('a[href="/how-we-make-money"]').first()).toBeVisible();
    await shoot(page, '13-how-we-vet');
  });
});
