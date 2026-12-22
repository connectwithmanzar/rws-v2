import { expect, test } from '@playwright/test';

test.describe('Origami Play motion', () => {
  test('points the guide at the search box and keeps the concept honest', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('/');
    const guide = page.locator('[data-char]');
    await expect(guide).toHaveAttribute('data-state', 'idle');
    await expect(page.locator('astro-island[component-url*="CharacterGuide"]')).not.toHaveAttribute(
      'ssr',
      '',
    );
    await page.locator('.search').hover();
    await expect(guide).toHaveAttribute('data-state', 'point');
    await expect(
      page.getByText('This is a scripted concept, no AI runs on this page.'),
    ).toBeVisible();
    await expect(page.locator('[data-chap="3"]')).toContainText(
      'This day is a sample, not a promise.',
    );
    await expect(page.locator('a[href*="/referral-programs"]')).toHaveCount(0);
    expect(errors.filter((line) => !line.includes('character.riv'))).toEqual([]);
  });

  test('does not scrub the day story when motion is reduced', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('[data-day]')).not.toHaveClass(/scrub/);
    const logo = page.locator('.rwsA-dot');
    if ((await logo.count()) > 0) {
      const animation = await logo.first().evaluate((el) => getComputedStyle(el).animationName);
      expect(animation === 'none' || animation === '').toBe(true);
    }
  });

  test('keeps marketing pages inside the viewport', async ({ page }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/', '/how-we-vet']) {
        await page.goto(path);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(overflow, `${path} at ${width}`).toBe(false);
      }
    }
  });
});

test('hydrates idle islands and advances the illustrated story', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const track = page.locator('.day__track');
  await track.evaluate((el) =>
    window.scrollTo(
      0,
      el.getBoundingClientRect().top + scrollY + (el.clientHeight - innerHeight) * 0.9,
    ),
  );
  for (const name of ['DrawnLine', 'DayStory', 'AiConcept']) {
    const island = page.locator(`astro-island[component-url*="${name}"]`);
    await expect(island).toHaveCount(1);
    await expect(island).not.toHaveAttribute('ssr', '');
  }
  await expect(page.locator('[data-day]')).toHaveClass(/scrub/);
  await track.evaluate((el) =>
    window.scrollTo(
      0,
      el.getBoundingClientRect().top + scrollY + (el.clientHeight - innerHeight) * 0.9,
    ),
  );
  await expect(page.locator('[data-chap="3"]')).toHaveClass(/is-active/);
  await expect(page.locator('[data-clock]')).not.toHaveText('07:00');
  await page.getByRole('button', { name: 'Part-time support, evenings, pay stated' }).click();
  const log = page.locator('.chat [aria-live="polite"]');
  await expect(log.locator('.sample-card')).toHaveCount(2);
  await expect(log).toContainText('Hours: evenings');
  await expect(log.getByRole('link')).toHaveAttribute('href', /pay_stated=1/);
  await page.locator('#concept-q').fill('Freelance writing');
  await page.getByRole('button', { name: 'Get my shortlist' }).click();
  await expect(log.getByRole('link')).toHaveAttribute('href', /type=freelance/);
});
