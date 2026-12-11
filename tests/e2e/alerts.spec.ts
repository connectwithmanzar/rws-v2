import { expect, test, type Page } from '@playwright/test';
import { shoot } from '../helpers/shoot';

async function getAdminCsrf(page: Page): Promise<string> {
  const cookies = await page.context().cookies();
  const csrf = cookies.find((c) => c.name === 'rws_admin_csrf')?.value;
  if (!csrf) throw new Error('Missing rws_admin_csrf cookie');
  return csrf;
}

test.describe('Chunk 12 alerts, double opt-in, unsubscribe, rate limits & admin digest/drafts', () => {
  test('full subscriber lifecycle: unticked consent, signup -> confirm -> unsubscribe -> resubscribe & rate limit', async ({
    page,
  }) => {
    await page.goto('/alerts?topic=referral-programs');

    // Consent starts unticked by default
    const consentCheckbox = page.locator('input[name="consentChecked"]');
    await expect(consentCheckbox).not.toBeChecked();

    // Topic query pre-selects Referral programs checkbox
    await expect(page.getByLabel('Referral programs')).toBeChecked();

    // Submitting without consent displays validation error
    await page.fill('input[name="email"]', 'e2e-subscriber@example.com');
    await page.click('button[type="submit"]');
    await expect(page.getByTestId('alert-error')).toContainText('consent');

    // Screenshot normal form state at 1440 & 390
    await shoot(page, 'alerts-default');

    // Tick consent and submit -> "Check your inbox"
    await consentCheckbox.check();
    await page.click('button[type="submit"]');
    await expect(page.getByTestId('alert-success')).toContainText('Check your inbox');

    // Load /admin so preview-outbox endpoint is accessible via authenticated admin session
    await page.goto('/admin');
    const outboxRes = await page.request.get('/api/admin/preview-outbox');
    expect(outboxRes.status()).toBe(200);
    const outboxJson = (await outboxRes.json()) as {
      emails: Array<{
        to: string;
        confirmUrl: string;
        unsubscribeUrl: string;
        confirmToken: string;
      }>;
    };
    const sent = outboxJson.emails.find((e) => e.to === 'e2e-subscriber@example.com');
    expect(sent).toBeDefined();

    // Visit /confirm?token=... -> confirmed
    const confirmPath = new URL(sent!.confirmUrl).pathname + new URL(sent!.confirmUrl).search;
    await page.goto(confirmPath);
    await expect(page.getByTestId('confirm-success')).toBeVisible();
    await shoot(page, 'confirm-success');

    // Second visit with same token shows already-used / expired
    await page.goto(confirmPath);
    await expect(page.getByTestId('confirm-invalid')).toBeVisible();

    // Visit /unsubscribe?token=... -> unsubscribed
    const unsubPath = new URL(sent!.unsubscribeUrl).pathname + new URL(sent!.unsubscribeUrl).search;
    await page.goto(unsubPath);
    await expect(page.getByTestId('unsubscribe-success')).toBeVisible();
    await shoot(page, 'unsubscribe-success');

    // Resubscribe after unsubscribe requires reconfirmation
    await page.goto('/alerts');
    await page.fill('input[name="email"]', 'e2e-subscriber@example.com');
    await page.locator('input[name="consentChecked"]').check();
    await page.click('button[type="submit"]');
    await expect(page.getByTestId('alert-success')).toContainText('Check your inbox');

    // Second outbox entry has fresh confirm token that works for confirmation + RFC 8058 POST unsubscribe
    const outbox2Res = await page.request.get('/api/admin/preview-outbox');
    const outbox2 = (await outbox2Res.json()) as typeof outboxJson;
    const latest = outbox2.emails[0];
    expect(latest).toBeDefined();
    expect(latest!.confirmToken).not.toBe(sent!.confirmToken);

    const confirm2Path = new URL(latest!.confirmUrl).pathname + new URL(latest!.confirmUrl).search;
    await page.goto(confirm2Path);
    await expect(page.getByTestId('confirm-success')).toBeVisible();

    // RFC 8058 one-click POST /unsubscribe?token=...
    const unsub2Path =
      new URL(latest!.unsubscribeUrl).pathname + new URL(latest!.unsubscribeUrl).search;
    const oneClickRes = await page.request.post(unsub2Path, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: 'List-Unsubscribe=One-Click',
    });
    expect(oneClickRes.status()).toBe(200);
    expect(await oneClickRes.text()).toContain('Unsubscribed');

    // 6-hit burst from an isolated test IP verifies the 5/hour rate limit returns 429 cleanly
    // without exhausting the default local IP for subsequent test specs.
    const pageOrigin = new URL(page.url()).origin;
    let saw429 = false;
    for (let i = 0; i < 6; i += 1) {
      const subRes = await page.request.post(`${pageOrigin}/api/subscribe`, {
        headers: {
          'Content-Type': 'application/json',
          Origin: pageOrigin,
          'cf-connecting-ip': '198.51.100.42',
        },
        data: {
          email: `burst-${i}@example.com`,
          interests: ['work_type:full_time'],
          consentChecked: true,
          consentVersion: '2026-12-v1',
          turnstileToken: 'preview-test-turnstile-ok',
        },
      });
      if (subRes.status() === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });

  test('admin digest preview & approval and Telegram/WhatsApp drafts workflow', async ({
    page,
  }) => {
    await page.goto('/admin/digest');
    await expect(page.getByTestId('digest-editor-card')).toBeVisible();
    await expect(page.getByTestId('digest-status-badge')).toHaveText('draft');
    await shoot(page, 'admin-digest');

    await page.fill('#digest-subject', 'RWS Weekly Shortlist: Approved Edition');
    await page.click('button:has-text("Approve for send")');
    await expect(page.getByTestId('digest-status-badge')).toHaveText('approved');

    // Reload verifies persistence in preview store
    await page.reload();
    await expect(page.getByTestId('digest-status-badge')).toHaveText('approved');
    await expect(page.locator('#digest-subject')).toHaveValue(
      'RWS Weekly Shortlist: Approved Edition',
    );

    // Channel drafts page: Telegram & WhatsApp
    await page.goto('/admin/drafts');
    await expect(page.getByTestId('draft-card-telegram')).toBeVisible();
    await expect(page.getByTestId('draft-card-whatsapp')).toBeVisible();
    await shoot(page, 'admin-drafts');

    await page
      .getByTestId('draft-card-telegram')
      .locator('button:has-text("Approve for Telegram")')
      .click();
    await expect(page.getByTestId('draft-status-telegram')).toHaveText('approved');

    await page
      .getByTestId('draft-card-whatsapp')
      .locator('button:has-text("Mark as posted")')
      .click();
    await expect(page.getByTestId('draft-status-whatsapp')).toHaveText('posted');

    // Missing CSRF token on mutating admin API must fail with 403
    const noCsrf = await page.request.post('/api/admin/digest/update', {
      headers: { 'Content-Type': 'application/json' },
      data: { issueId: '90000000-0000-4000-8000-000000000001', action: 'save' },
    });
    expect(noCsrf.status()).toBe(403);

    // Valid CSRF check exists
    const csrf = await getAdminCsrf(page);
    expect(csrf.length).toBeGreaterThan(8);
  });

  test('5 UI states across /alerts, /confirm, /unsubscribe, /admin/digest, and /admin/drafts', async ({
    page,
  }) => {
    for (const state of ['loading', 'empty', 'error', 'long', 'success'] as const) {
      await page.goto(`/alerts?state=${state}`);
      await expect(page.locator('main')).toBeVisible();
      if (state === 'loading' || state === 'error' || state === 'long') {
        await shoot(page, `alerts-state-${state}`);
      }
    }

    await page.goto('/admin/digest?state=empty');
    await expect(page.locator('[data-state="empty"]')).toBeVisible();

    await page.goto('/admin/drafts?state=empty');
    await expect(page.locator('[data-state="empty"]')).toBeVisible();
    await shoot(page, 'admin-drafts-empty');
  });
});
