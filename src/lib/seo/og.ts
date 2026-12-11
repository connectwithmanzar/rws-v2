export interface OgSvgOptions {
  eyebrow?: string;
  title: string;
  subtitle?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapTitleLines(title: string, maxCharsPerLine = 32): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if ((current ? `${current} ${word}` : word).length <= maxCharsPerLine) {
      current = current ? `${current} ${word}` : word;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === 2) break;
    }
  }
  if (current && lines.length < 3) {
    lines.push(current);
  }
  return lines.slice(0, 3);
}

/**
 * Renders a flat, token-faithful Meridian 1200x630 Open Graph SVG card.
 * Palette matches src/styles/tokens.css exactly; no gradients, shadows, or stock imagery.
 */
export function buildMeridianOgSvg(opts: OgSvgOptions): string {
  const eyebrow = escapeXml((opts.eyebrow ?? 'HAND-VETTED REMOTE SHORTLIST').slice(0, 48));
  const titleLines = wrapTitleLines(opts.title || 'Remote Work Syndicate');
  const subtitle = escapeXml(
    (
      opts.subtitle ??
      'Free global shortlist of vetted remote roles and verified referral programs. No accounts, no pay-to-rank.'
    ).slice(0, 120),
  );

  const lineSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="96" y="${238 + idx * 66}" fill="#0F1B2D" font-family="'Bricolage Grotesque', system-ui, sans-serif" font-size="56" font-weight="800" letter-spacing="-1.6">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

  const subtitleY = 238 + titleLines.length * 66 + 24;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeXml(opts.title)}">
  <rect width="1200" height="630" fill="#F3F5F4" />
  <rect x="44" y="44" width="1112" height="542" rx="20" fill="#FBFCFB" stroke="#0F1B2D" stroke-width="2" />
  <rect x="96" y="96" width="44" height="44" rx="10" fill="#0F1B2D" />
  <text x="118" y="126" text-anchor="middle" fill="#F3F5F4" font-family="'Bricolage Grotesque', system-ui, sans-serif" font-size="24" font-weight="800">R</text>
  <text x="156" y="125" fill="#0F1B2D" font-family="'Figtree', system-ui, sans-serif" font-size="22" font-weight="700">Remote Work Syndicate</text>
  <rect x="940" y="96" width="164" height="40" rx="20" fill="#E3F1EA" />
  <text x="1022" y="122" text-anchor="middle" fill="#1F6B4A" font-family="'Figtree', system-ui, sans-serif" font-size="16" font-weight="700">Human-vetted</text>
  <text x="96" y="176" fill="#2444CC" font-family="'Figtree', system-ui, sans-serif" font-size="16" font-weight="700" letter-spacing="1.4">${eyebrow}</text>
  ${lineSvg}
  <text x="96" y="${subtitleY}" fill="#434E5F" font-family="'Figtree', system-ui, sans-serif" font-size="22" font-weight="500">${subtitle}</text>
  <rect x="96" y="492" width="1008" height="42" rx="10" fill="#E7EBE9" stroke="#7A8582" stroke-width="1.5" />
  <rect x="298" y="492" width="336" height="42" fill="#E1E7FA" stroke="#2444CC" stroke-width="1.5" />
  <rect x="172" y="504" width="420" height="18" rx="6" fill="#0F1B2D" />
  <text x="96" y="560" fill="#5A6576" font-family="'Figtree', system-ui, sans-serif" font-size="16" font-weight="600">00:00 UTC</text>
  <text x="600" y="560" text-anchor="middle" fill="#2444CC" font-family="'Figtree', system-ui, sans-serif" font-size="16" font-weight="700">Core overlap hours</text>
  <text x="1104" y="560" text-anchor="end" fill="#5A6576" font-family="'Figtree', system-ui, sans-serif" font-size="16" font-weight="600">24:00 UTC</text>
</svg>`;
}
