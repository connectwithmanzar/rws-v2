import { expect, test } from '@playwright/test';
import { shoot } from '../helpers/shoot';

test.describe('Chunk 6 Admin workspace', () => {
  test('renders preview mock banners, enforces CSRF on POST, clears 20-role queue by keyboard, and verifies pay rule', async ({
    page,
    request,
  }) => {
    // Reject cross-origin/missing CSRF POSTs even in preview-mock
    const badPost = await request.post('/api/admin/manual-add', {
      data: {
        title: 'Blocked CSRF Test',
        companyName: 'Test',
        applyUrl: 'https://test.example/apply',
        workType: 'full_time',
        summary: 'Summary long enough to validate schema fields.',
      },
    });
    expect(badPost.status()).toBe(403);

    await page.goto('/admin');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByTestId('preview-mock-banner')).toContainText('PREVIEW MOCK AUTH');
    await expect(page.getByTestId('turnstile-test-banner')).toContainText('Turnstile TEST keys');
    await expect(page.locator('[data-hydrated="true"]')).toBeVisible();

    // Open keyboard help modal with ? and close with Escape
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog')).toContainText('Keyboard shortcuts');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Timed keyboard triage of 20 seeded queue items (well under 15 minutes)
    const startMs = Date.now();
    await expect(page.getByTestId('queue-remaining-count')).toContainText('22 roles remaining');

    // 1. Navigate with J/K and Skip S
    await page.keyboard.press('j');
    await page.keyboard.press('k');
    await page.keyboard.press('s');

    // 2. Reject one role with R modal
    await page.keyboard.press('r');
    await expect(page.getByRole('dialog')).toContainText('Reject role');
    await page.getByRole('button', { name: 'Confirm reject' }).click();
    await expect(page.getByTestId('queue-remaining-count')).toContainText('21 roles remaining');

    // 3. Approve 19 valid roles rapidly with keyboard A
    for (let i = 0; i < 19; i++) {
      const beforeText = await page.getByTestId('queue-remaining-count').textContent();
      await page.keyboard.press('a');
      await expect(page.getByTestId('queue-remaining-count')).not.toHaveText(beforeText ?? '');
    }

    const elapsedMs = Date.now() - startMs;
    expect(elapsedMs).toBeLessThan(60_000);
    await expect(page.getByTestId('queue-remaining-count')).toContainText('2 roles remaining');

    // Navigate to the non-full-time missing-pay role and verify pay rule blocks direct Approve
    await page.getByRole('button', { name: /Missing Pay/i }).click();
    await page.keyboard.press('a');
    await expect(page.getByRole('alert').first()).toContainText(
      'Non-full-time roles require a stated pay range before approval',
    );

    // Press E, fill hourly pay, and Save & Approve
    await page.keyboard.press('e');
    await page.getByLabel('Pay min').fill('45');
    await page.getByLabel('Pay max').fill('60');
    await page.getByRole('button', { name: 'Save & Approve' }).click();
    await expect(page.getByTestId('queue-remaining-count')).toContainText('1 roles remaining');

    // Verify audit log recorded our actions
    await page.getByTestId('admin-tab-audit').click();
    await expect(page.locator('table')).toContainText('job_approve');
    await expect(page.locator('table')).toContainText('job_reject');
  });

  test('captures 1440 and 390 screenshots of every admin tab and all five UI states', async ({
    page,
  }) => {
    const tabs = [
      'queue',
      'manual',
      'spot-check',
      'reports',
      'rejected',
      'sources',
      'referrals',
      'audit',
    ] as const;

    for (const tab of tabs) {
      await page.goto(`/admin?tab=${tab}`);
      await expect(page.getByTestId(`admin-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
      await shoot(page, `06-admin-${tab}`);
    }

    for (const state of ['loading', 'empty', 'error', 'long', 'success'] as const) {
      await page.goto(`/admin?tab=queue&state=${state}`);
      await expect(page.locator(`[data-state="${state}"]`).first()).toBeVisible();
      await shoot(page, `06-admin-queue-state-${state}`);
    }

    // Long-text stress check on tabular tabs at 1440 & 390
    for (const tab of ['reports', 'rejected'] as const) {
      await page.goto(`/admin?tab=${tab}&state=long`);
      await expect(page.locator(`[data-state="long"]`).first()).toBeVisible();
      await shoot(page, `06-admin-${tab}-state-long`);
    }
  });
});
