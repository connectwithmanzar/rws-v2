import { expect, test } from '@playwright/test';
import { shoot } from '../helpers/shoot';

test.describe('Chunk 7 Calibration checkpoint', () => {
  test('shows auto-approve OFF banner, disagreement table, CSV export, and 5 UI states at 1440 and 390', async ({
    page,
  }) => {
    await page.goto('/admin/calibration');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByTestId('calibration-gate-banner')).toContainText(
      'Auto-approve is OFF. It can be enabled after 50 reviewed decisions at ≥ 95% agreement.',
    );

    const csvHref = await page.getByTestId('download-disagreements-csv').getAttribute('href');
    expect(csvHref).toBe('/api/admin/calibration/disagreements.csv');
    const csvRes = await page.request.get(csvHref!);
    expect(csvRes.status()).toBe(200);
    expect(csvRes.headers()['content-type']).toContain('text/csv');
    const csvBody = await csvRes.text();
    expect(csvBody).toContain('review_action_id,created_at,job_id,job_title');
    expect(csvBody).toContain('QuickTask Ventures');

    for (const state of ['loading', 'empty', 'error', 'long', 'success'] as const) {
      await page.goto(`/admin/calibration?state=${state}`);
      await expect(page.locator(`[data-state="${state}"]`).first()).toBeVisible();
      if (state === 'empty') {
        await expect(page.locator('[data-state="empty"]')).toContainText('No decisions yet');
      }
      await shoot(page, `07-calibration-state-${state}`);
    }
  });
});
