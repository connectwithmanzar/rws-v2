export interface IntroContent {
  status: 'DRAFT' | 'APPROVED';
  approved: boolean;
  paragraph: string;
}

const RAW_INTRO_FILES = import.meta.glob('/content/intros/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

interface ParsedFrontmatterDoc {
  status: 'DRAFT' | 'APPROVED';
  approved: boolean;
  body: string;
}

export function parseIntroMarkdown(raw: string): ParsedFrontmatterDoc {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized.startsWith('---')) {
    return { status: 'DRAFT', approved: false, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---', 3);
  if (endIdx === -1) {
    return { status: 'DRAFT', approved: false, body: normalized };
  }

  const frontmatter = normalized.slice(3, endIdx);
  const body = normalized.slice(endIdx + 4).trim();
  const statusMatch = /^status:\s*(DRAFT|APPROVED)\s*$/im.exec(frontmatter);
  const approvedMatch = /^approved:\s*(true|false)\s*$/im.exec(frontmatter);

  const statusValue = statusMatch?.[1]?.toUpperCase() === 'APPROVED' ? 'APPROVED' : 'DRAFT';
  const approvedBool = approvedMatch?.[1]?.toLowerCase() === 'true';
  const approved = statusValue === 'APPROVED' && approvedBool;

  return {
    status: approved ? 'APPROVED' : 'DRAFT',
    approved,
    body,
  };
}

function pickSectionParagraph(body: string, key: string): string {
  const lines = body.split('\n');
  const sections = new Map<string, string[]>();
  let currentKey = 'default';

  for (const line of lines) {
    const headingMatch = /^##\s+([a-z0-9-]+)\s*$/i.exec(line.trim());
    if (headingMatch?.[1]) {
      currentKey = headingMatch[1].toLowerCase();
      if (!sections.has(currentKey)) {
        sections.set(currentKey, []);
      }
      continue;
    }
    const bucket = sections.get(currentKey) ?? [];
    bucket.push(line);
    sections.set(currentKey, bucket);
  }

  const chosen =
    sections.get(key.toLowerCase())?.join('\n').trim() ||
    sections.get('default')?.join('\n').trim() ||
    body;

  return chosen;
}

function readRawIntroFile(filename: string): string | null {
  for (const [fullPath, content] of Object.entries(RAW_INTRO_FILES)) {
    if (fullPath.endsWith(`/content/intros/${filename}`) || fullPath.endsWith(`/${filename}`)) {
      return content;
    }
  }
  return null;
}

export function getProgrammaticIntro(
  kind: 'work_type' | 'category' | 'country',
  slugKey: string,
): IntroContent {
  switch (kind) {
    case 'work_type': {
      const raw = readRawIntroFile(`work-type-${slugKey}.md`);
      if (!raw) {
        return {
          status: 'DRAFT',
          approved: false,
          paragraph:
            'Verified remote roles checked for authentic employers, compensation rules, and direct application links.',
        };
      }
      const parsed = parseIntroMarkdown(raw);
      return {
        status: parsed.status,
        approved: parsed.approved,
        paragraph: parsed.body,
      };
    }
    case 'category': {
      const raw = readRawIntroFile('categories.md');
      if (!raw) {
        return {
          status: 'DRAFT',
          approved: false,
          paragraph:
            'Hand-vetted remote roles in this discipline with transparent scope and direct employer links.',
        };
      }
      const parsed = parseIntroMarkdown(raw);
      return {
        status: parsed.status,
        approved: parsed.approved,
        paragraph: pickSectionParagraph(parsed.body, slugKey),
      };
    }
    case 'country': {
      const raw = readRawIntroFile('countries.md');
      if (!raw) {
        return {
          status: 'DRAFT',
          approved: false,
          paragraph:
            'Verified remote roles open to applicants working from this country, combining global and eligible openings.',
        };
      }
      const parsed = parseIntroMarkdown(raw);
      return {
        status: parsed.status,
        approved: parsed.approved,
        paragraph: pickSectionParagraph(parsed.body, slugKey),
      };
    }
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}
