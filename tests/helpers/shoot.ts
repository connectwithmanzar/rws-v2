import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface ShootOptions {
  fullPage?: boolean;
  skipAxe?: boolean;
  outDir?: string;
}

const VIEWPORTS = [
  { label: '1440', width: 1440, height: 900 },
  { label: '390', width: 390, height: 844 },
] as const;

export async function shoot(page: Page, name: string, options: ShootOptions = {}): Promise<void> {
  const { fullPage = true, skipAxe = false, outDir = 'qa/screenshots' } = options;
  await fs.mkdir(outDir, { recursive: true });

  const consoleIssues: string[] = [];
  const pageErrors: string[] = [];

  const onConsole = (msg: { type: () => string; text: () => string }) => {
    const t = msg.type();
    if (t === 'error' || t === 'warning') {
      consoleIssues.push(`[${t}] ${msg.text()}`);
    }
  };
  const onPageError = (err: Error) => {
    pageErrors.push(err.message);
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);

  try {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => document.fonts.ready);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on ${name} at ${vp.width}px (scrollWidth=${overflow.scrollWidth})`,
      ).toBeLessThanOrEqual(vp.width);

      if (!skipAxe) {
        const axeResults = await new AxeBuilder({ page }).analyze();
        const seriousOrCritical = axeResults.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        );
        expect(
          seriousOrCritical,
          `Axe serious/critical issues on ${name} (${vp.label}): ${JSON.stringify(
            seriousOrCritical.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
          )}`,
        ).toHaveLength(0);
      }

      const filePath = path.join(outDir, `${name}-${vp.label}.png`);
      await page.screenshot({ path: filePath, fullPage });
    }

    expect(pageErrors, `Page errors on ${name}: ${pageErrors.join('; ')}`).toHaveLength(0);
    expect(
      consoleIssues,
      `Console warnings/errors on ${name}: ${consoleIssues.join('; ')}`,
    ).toHaveLength(0);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
}
