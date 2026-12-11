import { chromium } from 'playwright';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

// Standalone generator reading Meridian tokens to emit a crisp 1200x630 static OG PNG.
const bgCanvas = '#F3F5F4';
const bgSurface = '#FBFCFB';
const bgSunken = '#E7EBE9';
const bgTint = '#E1E7FA';
const bgInverse = '#0F1B2D';
const textSecondary = '#434E5F';
const textMuted = '#5A6576';
const accentAction = '#2444CC';
const positive = '#1F6B4A';
const positiveTint = '#E3F1EA';
const borderControl = '#7A8582';

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1200px;
      height: 630px;
      background: ${bgCanvas};
      padding: 40px;
      font-family: system-ui, -apple-system, sans-serif;
      color: ${bgInverse};
    }
    .card {
      width: 100%;
      height: 100%;
      background: ${bgSurface};
      border: 2px solid ${bgInverse};
      border-radius: 20px;
      padding: 48px 56px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
      font-weight: 700;
      font-size: 22px;
    }
    .mark {
      width: 44px;
      height: 44px;
      border-radius: 10px;
      background: ${bgInverse};
      color: ${bgCanvas};
      display: grid;
      place-items: center;
      font-weight: 800;
      font-size: 24px;
    }
    .badge {
      padding: 8px 18px;
      border-radius: 999px;
      background: ${positiveTint};
      color: ${positive};
      font-size: 16px;
      font-weight: 700;
    }
    .eyebrow {
      color: ${accentAction};
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin-bottom: 14px;
    }
    h1 {
      font-size: 56px;
      line-height: 1.04;
      font-weight: 800;
      letter-spacing: -0.03em;
      max-width: 900px;
      margin-bottom: 16px;
    }
    .sub {
      font-size: 22px;
      line-height: 1.45;
      color: ${textSecondary};
      max-width: 920px;
    }
    .ruler-wrap {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ruler-track {
      position: relative;
      height: 42px;
      background: ${bgSunken};
      border: 1.5px solid ${borderControl};
      border-radius: 10px;
      overflow: hidden;
    }
    .ruler-band {
      position: absolute;
      left: 25%;
      width: 34%;
      top: 0;
      bottom: 0;
      background: ${bgTint};
      border-inline: 2px solid ${accentAction};
    }
    .ruler-bar {
      position: absolute;
      left: 12%;
      width: 44%;
      top: 11px;
      height: 18px;
      border-radius: 6px;
      background: ${bgInverse};
    }
    .ruler-labels {
      display: flex;
      justify-content: space-between;
      font-size: 15px;
      font-weight: 600;
      color: ${textMuted};
    }
    .ruler-labels .mid { color: ${accentAction}; font-weight: 700; }
  </style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div class="brand"><div class="mark">R</div><span>Remote Work Syndicate</span></div>
      <div class="badge">Human-vetted · No pay-to-rank</div>
    </div>
    <div>
      <div class="eyebrow">Global remote shortlist</div>
      <h1>Remote roles vetted before they reach your week.</h1>
      <p class="sub">Full-time, part-time, freelance &amp; AI training roles with real compensation and direct employer links.</p>
    </div>
    <div class="ruler-wrap">
      <div class="ruler-track">
        <div class="ruler-band"></div>
        <div class="ruler-bar"></div>
      </div>
      <div class="ruler-labels">
        <span>00:00 UTC</span>
        <span class="mid">Core overlap &amp; async schedules</span>
        <span>24:00 UTC</span>
      </div>
    </div>
  </div>
</body>
</html>`;

async function run() {
  const systemChrome = '/usr/local/bin/google-chrome';
  const useSystem = fsSync.existsSync(systemChrome);
  const browser = await chromium.launch(
    useSystem
      ? { executablePath: systemChrome, args: ['--no-sandbox', '--disable-dev-shm-usage'] }
      : undefined,
  );
  try {
    const publicDir = path.resolve(process.cwd(), 'public');
    await fs.mkdir(publicDir, { recursive: true });

    const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    await page.setContent(html);
    await page.screenshot({ path: path.resolve(publicDir, 'og-default.png') });
    console.info('Generated public/og-default.png');

    const svgText = await fs.readFile(path.resolve(publicDir, 'favicon.svg'), 'utf8');
    const iconHtml = `<!doctype html><html><body style="margin:0;padding:0;background:transparent">${svgText}</body></html>`;

    const p32 = await browser.newPage({ viewport: { width: 32, height: 32 } });
    await p32.setContent(iconHtml);
    await p32.screenshot({
      path: path.resolve(publicDir, 'favicon-32x32.png'),
      omitBackground: true,
    });
    await p32.close();
    console.info('Generated public/favicon-32x32.png');

    const p180 = await browser.newPage({ viewport: { width: 180, height: 180 } });
    await p180.setContent(iconHtml);
    await p180.screenshot({
      path: path.resolve(publicDir, 'apple-touch-icon.png'),
      omitBackground: true,
    });
    await p180.close();
    console.info('Generated public/apple-touch-icon.png');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
