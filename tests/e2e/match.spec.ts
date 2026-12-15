import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { buildMinimalDocxBuffer, buildMinimalPdfBuffer } from '../helpers/cv-binary-fixtures';
import { shoot } from '../helpers/shoot';

const BASE_ORIGIN = 'http://127.0.0.1:4321';

test.describe('Chunk 10 — On-device Match me privacy & UI states', () => {
  test('/match sets CSP connect-src self and defers binary parsers until CV path chosen', async ({
    page,
  }) => {
    const requestedUrls: string[] = [];
    page.on('request', (req) => requestedUrls.push(req.url()));

    const response = await page.goto('/match', { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(200);
    const csp = response?.headers()['content-security-policy'] ?? '';
    expect(csp).toContain("connect-src 'self'");

    await expect(page.getByTestId('match-privacy-notice')).toContainText(
      'Your CV never leaves this device',
    );
    expect(requestedUrls.some((u) => u.includes('pdf.worker'))).toBe(false);
    expect(requestedUrls.some((u) => u.toLowerCase().includes('mammoth'))).toBe(false);
  });

  test('Privacy proof: PDF, DOCX, and pasted CVs never send CV text or profile bytes over the network', async ({
    page,
  }, testInfo) => {
    const capturedRequests: Array<{
      url: string;
      method: string;
      postData: string | null;
    }> = [];

    page.on('request', (req) => {
      capturedRequests.push({
        url: req.url(),
        method: req.method(),
        postData: req.postData(),
      });
    });

    const assertZeroLeak = (canaries: string[]) => {
      for (const req of capturedRequests) {
        expect(req.url.startsWith(BASE_ORIGIN), `Unexpected external URL: ${req.url}`).toBe(true);
        expect(
          ['GET', 'HEAD'].includes(req.method),
          `Unexpected mutating HTTP method ${req.method} to ${req.url}`,
        ).toBe(true);
        expect(req.postData).toBeNull();
        for (const secret of canaries) {
          expect(req.url).not.toContain(secret);
        }
      }
    };

    // 1. Plain-text paste path with canary strings
    const pasteCanary = 'CANARY_PASTE_SECRET_9941_JORDAN_AVERY';
    const pasteEmail = 'canary.jordan.9941@example.test';
    await page.goto('/match', { waitUntil: 'networkidle' });
    await page.getByTestId('choose-cv-path').click();
    await page.getByTestId('cv-drop-panel').waitFor({ state: 'visible' });
    await shoot(page, 'match-cv-drop');

    await page
      .locator('#cv-paste-textarea')
      .fill(
        `${pasteCanary}\n${pasteEmail}\nSan Francisco, United States\nStaff TypeScript PostgreSQL Cloudflare Workers Full-time Engineer`,
      );
    await page.getByRole('button', { name: 'Extract skills on this device' }).click();

    await page.getByTestId('profile-editor').waitFor({ state: 'visible' });
    await expect(page.getByTestId('profile-skills-list')).toContainText('TypeScript');
    await page.getByTestId('run-match-btn').click();
    await page.getByTestId('match-results-list').waitFor({ state: 'visible' });
    await expect(page.getByTestId('match-count')).toContainText('strong');
    assertZeroLeak([pasteCanary, pasteEmail]);

    // 2. Real binary PDF upload path
    const pdfCanary = 'CANARY_PDF_TOKEN_7721';
    const pdfBuf = buildMinimalPdfBuffer([
      `${pdfCanary} Bengaluru India`,
      'Python TypeScript RLHF LLM Evaluation Part-time 20 hours/week',
    ]);
    const pdfPath = path.join(testInfo.outputDir, 'sample-cv.pdf');
    fs.mkdirSync(testInfo.outputDir, { recursive: true });
    fs.writeFileSync(pdfPath, pdfBuf);

    await page.goto('/match', { waitUntil: 'networkidle' });
    await page.getByTestId('choose-cv-path').click();
    await page.locator('#cv-file-input').setInputFiles(pdfPath);
    await page.getByTestId('profile-editor').waitFor({ state: 'visible', timeout: 15_000 });
    await expect(page.getByTestId('profile-skills-list')).toContainText('Python');
    await page.getByTestId('run-match-btn').click();
    await page.getByTestId('match-results-list').waitFor({ state: 'visible' });
    assertZeroLeak([pasteCanary, pasteEmail, pdfCanary]);

    // 3. Real binary DOCX upload path
    const docxCanary = 'CANARY_DOCX_TOKEN_8832';
    const docxBuf = buildMinimalDocxBuffer([
      `${docxCanary} Toronto Canada`,
      'Freelance Accessibility WCAG Playwright React Engineer 20 hours/week',
    ]);
    const docxPath = path.join(testInfo.outputDir, 'sample-cv.docx');
    fs.writeFileSync(docxPath, docxBuf);

    await page.goto('/match', { waitUntil: 'networkidle' });
    await page.getByTestId('choose-cv-path').click();
    await page.locator('#cv-file-input').setInputFiles(docxPath);
    await page.getByTestId('profile-editor').waitFor({ state: 'visible', timeout: 15_000 });
    await expect(page.getByTestId('profile-skills-list')).toContainText('Accessibility');
    await page.getByTestId('run-match-btn').click();
    await page.getByTestId('match-results-list').waitFor({ state: 'visible' });
    assertZeroLeak([pasteCanary, pasteEmail, pdfCanary, docxCanary]);
  });

  test('Unreadable file shows error + "Paste text instead" fallback', async ({
    page,
  }, testInfo) => {
    const corruptPath = path.join(testInfo.outputDir, 'broken.pdf');
    fs.mkdirSync(testInfo.outputDir, { recursive: true });
    fs.writeFileSync(corruptPath, Buffer.from('not-a-valid-pdf-binary-blob', 'utf8'));

    await page.goto('/match', { waitUntil: 'networkidle' });
    await page.getByTestId('choose-cv-path').click();
    await page.locator('#cv-file-input').setInputFiles(corruptPath);

    await page.getByTestId('cv-parse-error').waitFor({ state: 'visible', timeout: 10_000 });
    await expect(page.getByTestId('paste-instead-btn')).toBeVisible();
    await page.getByTestId('paste-instead-btn').click();
    await expect(page.locator('#cv-paste-textarea')).toBeFocused();
  });

  test('5-question wizard, ProfileEditor, localStorage opt-in (off by default), and Forget flow', async ({
    page,
  }) => {
    await page.goto('/match', { waitUntil: 'networkidle' });
    await page.getByTestId('choose-questions-path').click();
    await page.getByTestId('questions-panel').waitFor({ state: 'visible' });
    await shoot(page, 'match-questions-step1');

    // Step 1: Work type
    await page.getByRole('button', { name: 'AI training' }).click();
    await page.getByTestId('question-next-btn').click();

    // Step 2: Hours
    await page.getByRole('button', { name: 'Up to 25 hours / week' }).click();
    await page.getByTestId('question-next-btn').click();

    // Step 3: Country
    await page.locator('#q-country-select').selectOption('IN');
    await page.getByTestId('question-next-btn').click();

    // Step 4: Skills
    await page.getByRole('button', { name: 'Python' }).click();
    await page.getByRole('button', { name: 'TypeScript' }).click();
    await page.getByTestId('question-next-btn').click();

    // Step 5: Pay
    await page.locator('#q-min-pay').fill('40');
    await page.getByTestId('question-finish-btn').click();

    // ProfileEditor: localStorage must still be empty (off by default)
    await page.getByTestId('profile-editor').waitFor({ state: 'visible' });
    const storedBeforeOptIn = await page.evaluate(() =>
      window.localStorage.getItem('rws_match_profile_v1'),
    );
    expect(storedBeforeOptIn).toBeNull();
    await shoot(page, 'match-profile-editor');

    // Opt in to remember on device, verify saved, then forget
    await page
      .getByLabel('Remember profile on this device (browser localStorage only — off by default)')
      .check();
    const storedAfterOptIn = await page.evaluate(() =>
      window.localStorage.getItem('rws_match_profile_v1'),
    );
    expect(storedAfterOptIn).not.toBeNull();

    await page.getByTestId('run-match-btn').click();
    await page.getByTestId('match-results-list').waitFor({ state: 'visible' });
    await expect(page.getByTestId('match-results-list')).toContainText('Strong match');
    await expect(page.getByTestId('match-results-list')).not.toContainText('%');

    await page.getByRole('button', { name: 'Forget saved profile' }).click();
    const storedAfterForget = await page.evaluate(() =>
      window.localStorage.getItem('rws_match_profile_v1'),
    );
    expect(storedAfterForget).toBeNull();
  });

  test('All five required UI states at 1440x900 and 390x844', async ({ page }) => {
    await page.goto('/match?state=loading', { waitUntil: 'networkidle' });
    await page.locator('[data-state="loading"]').waitFor({ state: 'visible' });
    await shoot(page, 'match-state-loading');

    await page.goto('/match?state=empty', { waitUntil: 'networkidle' });
    await page.locator('[data-state="empty"]').waitFor({ state: 'visible' });
    await expect(page.getByTestId('match-empty-alerts-link')).toHaveAttribute('href', /\/alerts/);
    await shoot(page, 'match-state-empty');

    await page.goto('/match?state=error', { waitUntil: 'networkidle' });
    await page.locator('[data-state="error"]').waitFor({ state: 'visible' });
    await shoot(page, 'match-state-error');

    await page.goto('/match?state=long', { waitUntil: 'networkidle' });
    await page.locator('[data-state="long"]').waitFor({ state: 'visible' });
    await shoot(page, 'match-state-long');

    await page.goto('/match?state=success', { waitUntil: 'networkidle' });
    await page.locator('[data-state="success"]').waitFor({ state: 'visible' });
    await shoot(page, 'match-state-success');
  });
});
