import { expect, test, type Page } from '@playwright/test';
import { shoot } from '../helpers/shoot';

async function getAdminCsrf(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const csrf = cookies.find((c) => c.name === 'rws_admin_csrf')?.value;
  if (!csrf) throw new Error('Missing rws_admin_csrf cookie after loading /admin');
  return csrf;
}

test.describe('Chunk 11 /referral-programs directory, detail page, and /go/ref/[id]', () => {
  test('renders empty state at launch, publishes 3 programs via /admin, displays disclosures & logs /go/ref clicks', async ({
    page,
  }) => {
    // 1. Launch state (0 published programs) renders honest empty state + alert form
    await page.goto('/referral-programs');
    await expect(page.locator('[data-state="empty"]')).toContainText(
      "We're re-verifying every program's terms. Get alerts when this page goes live.",
    );
    await expect(page.locator('form[action="/alerts"] input[name="email"]')).toBeVisible();
    await shoot(page, 'referrals-empty');

    // 2. Navigate to /admin?tab=referrals, verify OnFrontiers cannot be published, and publish 3 test programs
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
      // 3. Reload /referral-programs and verify all 3 programs appear grouped, dated, and disclosed
      await page.goto('/referral-programs');
      await expect(page.locator('[data-group-kind="worker"]')).toContainText('BairesDev');
      await expect(page.locator('[data-group-kind="client"]')).toContainText('Upwork');
      await expect(page.locator('[data-group-kind="recruiter"]')).toContainText('Paraform');
      await expect(page.locator('body')).not.toContainText('OnFrontiers');

      await expect(page.locator('[data-program-slug="bairesdev"]')).toContainText(
        'Checked on 11 Dec 2026',
      );
      await expect(page.locator('[data-program-slug="bairesdev"]')).toContainText(
        '$1,000 per successful referral',
      );
      await expect(page.locator('[data-program-slug="upwork-client"]')).toContainText(
        'RWS may earn a fee if you join through this link, at no cost to you',
      );

      await shoot(page, 'referrals-published-3');

      // 4. Filters update query params and narrow visible cards
      await page.getByLabel('Program kind').selectOption('client');
      await expect(page).toHaveURL(/kind=client/);
      await expect(page.locator('[data-program-slug="upwork-client"]')).toBeVisible();
      await expect(page.locator('[data-program-slug="bairesdev"]')).toHaveCount(0);
      await page.getByRole('button', { name: 'Reset' }).click();
      await expect(page.locator('[data-program-slug="bairesdev"]')).toBeVisible();

      // 5. Detail page renders verbatim payout, FAQ, disclosure, and OnFrontiers 404s
      await page.goto('/referral-programs/upwork-client');
      await expect(page.locator('h1')).toContainText('Upwork');
      await expect(page.locator('body')).toContainText('Checked on 11 Dec 2026');
      await expect(page.locator('body')).toContainText(
        'RWS may earn a fee if you join through this link, at no cost to you',
      );
      await expect(page.locator('body')).toContainText('Program FAQ');
      await shoot(page, 'referrals-detail');

      const onfrontiersDetailRes = await page.request.get('/referral-programs/onfrontiers');
      expect(onfrontiersDetailRes.status()).toBe(404);

      // 6. Verify /go/ref/[id] returns 302 and logs 1 click each
      for (const target of [bairesdev!, upwork!, paraform!]) {
        const goRes = await page.request.get(`/go/ref/${target.id}?ch=web`, {
          maxRedirects: 0,
        });
        expect(goRes.status()).toBe(302);
        const expectedLocation = target.affiliateUrl ?? target.programUrl;
        expect(goRes.headers()['location']).toBe(expectedLocation);
        expect(goRes.headers()['x-robots-tag']).toContain('noindex');
      }

      const afterClicksRes = await page.request.get('/api/admin/snapshot');
      const { snapshot: afterSnapshot } = (await afterClicksRes.json()) as {
        snapshot: {
          referrals: Array<{ id: string; clickCount?: number }>;
        };
      };
      for (const target of [bairesdev!, upwork!, paraform!]) {
        const row = afterSnapshot.referrals.find((r) => r.id === target.id);
        expect(row?.clickCount).toBe(1);
      }

      // Draft or invalid UUID /go/ref returns 404
      const draftGoRes = await page.request.get(`/go/ref/${onfrontiers!.id}`, {
        maxRedirects: 0,
      });
      expect(draftGoRes.status()).toBe(404);
      const badUuidRes = await page.request.get('/go/ref/not-a-uuid', { maxRedirects: 0 });
      expect(badUuidRes.status()).toBe(404);

      // Landing page renders conditional ReferralTeaser once >= 1 referral program is published
      await page.goto('/');
      await expect(page.locator('#referral-teaser-heading')).toBeVisible();
      await expect(page.locator('.referral-teaser-card').first()).toContainText('Quoted payout:');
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

  test('renders all 5 UI states cleanly at 1440 and 390 without axe or console errors', async ({
    page,
  }) => {
    for (const state of ['loading', 'empty', 'error', 'long', 'success'] as const) {
      await page.goto(`/referral-programs?state=${state}`);
      await expect(page.locator(`[data-state="${state}"]`)).toBeVisible();
      await shoot(page, `referrals-state-${state}`);
    }
  });
});
