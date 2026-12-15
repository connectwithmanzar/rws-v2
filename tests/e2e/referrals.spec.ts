import { expect, test, type Page } from '@playwright/test';
import { shoot } from '../helpers/shoot';

async function getAdminCsrf(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const csrf = cookies.find((c) => c.name === 'rws_admin_csrf')?.value;
  if (!csrf) throw new Error('Missing rws_admin_csrf cookie after loading /admin');
  return csrf;
}

test.describe('Chunk 11 referral programmes stay in admin and off the public site', () => {
  test('publishes 3 programs via /admin and returns 404 for the public directory and click route', async ({
    page,
  }) => {
    for (const route of [
      '/referral-programs',
      '/referral-programs/upwork-client',
      '/go/ref/not-a-uuid',
    ]) {
      const hidden = await page.request.get(route, { maxRedirects: 0 });
      expect(hidden.status(), route).toBe(404);
    }

    // Navigate to /admin?tab=referrals, verify OnFrontiers cannot be published, and publish 3 test programs
    await page.goto('/admin?tab=referrals');
    await expect(page.locator('[data-hydrated="true"]')).toBeVisible();
    const adminOrigin = new URL(page.url()).origin;
    const csrf = await getAdminCsrf(page);

    const stateRes = await page.request.get('/api/admin/snapshot');
    expect(stateRes.status()).toBe(200);
    const { snapshot } = (await stateRes.json()) as {
      snapshot: {
        referrals: Array<{
          id: string;
          slug: string;
          name: string;
          programUrl: string;
          affiliateUrl: string | null;
        }>;
      };
    };

    const bairesdev = snapshot.referrals.find((r) => r.slug === 'bairesdev');
    const upwork = snapshot.referrals.find((r) => r.slug === 'upwork-client');
    const paraform = snapshot.referrals.find((r) => r.slug === 'paraform-recruiter');
    const onfrontiers = snapshot.referrals.find((r) => r.slug === 'onfrontiers');
    expect(bairesdev).toBeDefined();
    expect(upwork).toBeDefined();
    expect(paraform).toBeDefined();
    expect(onfrontiers).toBeDefined();

    // OnFrontiers must reject publish (400 INVALID_INPUT) even with valid CSRF + Origin
    const onfrontiersAttempt = await page.request.post('/api/admin/referrals/update', {
      headers: {
        Origin: adminOrigin,
        'X-CSRF-Token': csrf,
      },
      data: {
        programId: onfrontiers!.id,
        publicPostingAllowed: true,
        needsRecheck: false,
        termsCheckedAt: '2026-12-11',
        status: 'published',
      },
    });
    expect(onfrontiersAttempt.status()).toBe(400);

    // Publish BairesDev directly via the /admin UI modal
    await page.getByRole('button', { name: 'Edit / Publish — BairesDev' }).click();
    await expect(page.getByRole('dialog')).toContainText('Manage referral program: BairesDev');
    await page.getByLabel('Terms checked date').fill('2026-12-11');
    await page.getByLabel('Public posting allowed by program terms?').selectOption('yes');
    await page.getByLabel('Recheck complete (clears needs_recheck)').check();
    await page.getByRole('button', { name: 'Publish program' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Publish Upwork (with affiliate disclosure) and Paraform (recruiter) via authenticated admin API
    for (const target of [upwork!, paraform!]) {
      const pubRes = await page.request.post('/api/admin/referrals/update', {
        headers: {
          Origin: adminOrigin,
          'X-CSRF-Token': csrf,
        },
        data: {
          programId: target.id,
          publicPostingAllowed: true,
          needsRecheck: false,
          termsCheckedAt: '2026-12-11',
          status: 'published',
        },
      });
      expect(pubRes.status()).toBe(200);
    }

    try {
      const published = await page.request.get('/api/admin/snapshot');
      const { snapshot: afterPublish } = (await published.json()) as {
        snapshot: { referrals: Array<{ slug: string; status: string }> };
      };
      for (const slug of ['bairesdev', 'upwork-client', 'paraform-recruiter']) {
        expect(afterPublish.referrals.find((row) => row.slug === slug)?.status).toBe('published');
      }
      expect(afterPublish.referrals.find((row) => row.slug === 'onfrontiers')?.status).not.toBe(
        'published',
      );

      for (const route of [
        '/referral-programs',
        '/referral-programs/upwork-client',
        '/referral-programs/onfrontiers',
        `/go/ref/${bairesdev!.id}`,
        `/go/ref/${onfrontiers!.id}`,
      ]) {
        const hidden = await page.request.get(route, { maxRedirects: 0 });
        expect(hidden.status(), route).toBe(404);
      }

      await page.goto('/');
      await expect(page.locator('header a[href="/referral-programs"]')).toHaveCount(0);
      await expect(page.locator('footer a[href="/referral-programs"]')).toHaveCount(0);
      await expect(page.locator('a[href^="/go/ref/"]')).toHaveCount(0);
      await shoot(page, 'referrals-public-hidden');
    } finally {
      // Restore draft status in preview state so subsequent tests start cleanly at 0 published
      for (const target of [bairesdev!, upwork!, paraform!]) {
        await page.request.post('/api/admin/referrals/update', {
          headers: {
            Origin: adminOrigin,
            'X-CSRF-Token': csrf,
          },
          data: {
            programId: target.id,
            needsRecheck: true,
            termsCheckedAt: null,
            status: 'draft',
          },
        });
      }
    }
  });

  test('public referral URLs stay 404 at 1440 and 390', async ({ page }) => {
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      for (const route of [
        '/referral-programs',
        '/referral-programs/upwork-client?state=success',
      ]) {
        const hidden = await page.request.get(route, { maxRedirects: 0 });
        expect(hidden.status(), `${route} @ ${viewport.width}`).toBe(404);
      }
    }
  });
});
