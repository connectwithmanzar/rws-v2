import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import path from 'node:path';

const configFile = path.resolve(process.cwd(), 'stylelint.config.mjs');

describe('stylelint token enforcement', () => {
  it('fails when a component stylesheet uses a raw hex colour', async () => {
    const res = await stylelint.lint({
      code: '.bad { color: #2444cc; }',
      codeFilename: path.resolve(process.cwd(), 'src/components/BadSample.css'),
      configFile,
    });
    expect(res.errored).toBe(true);
    expect(res.results[0]?.warnings.some((w) => w.rule === 'color-no-hex')).toBe(true);
  });

  it('fails when a component stylesheet uses raw rgb() or px font-size', async () => {
    const res = await stylelint.lint({
      code: '.bad { color: rgb(15 27 45); font-size: 16px; }',
      codeFilename: path.resolve(process.cwd(), 'src/components/BadSample2.css'),
      configFile,
    });
    expect(res.errored).toBe(true);
  });

  it('passes across all files in src/', async () => {
    const res = await stylelint.lint({
      files: 'src/**/*.{css,astro}',
      configFile,
    });
    expect(res.errored).toBe(false);
  });
});
