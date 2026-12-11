import skillsJson from './skills.json';

export interface SkillEntry {
  canonical: string;
  category: string;
  weight: number;
  aliases: string[];
}

export const SKILL_DICTIONARY: ReadonlyArray<SkillEntry> = skillsJson as SkillEntry[];

const CATEGORY_ALIAS_MAP: Record<string, string> = {
  'design-ux': 'design',
  'product-management': 'product',
};

export function normalizeCategorySlug(slug: string | null | undefined): string | null {
  if (!slug) return null;
  const trimmed = slug.trim().toLowerCase();
  if (!trimmed) return null;
  return CATEGORY_ALIAS_MAP[trimmed] ?? trimmed;
}

const CANONICAL_BY_LOOKUP = new Map<string, SkillEntry>();
for (const entry of SKILL_DICTIONARY) {
  CANONICAL_BY_LOOKUP.set(entry.canonical.toLowerCase(), entry);
  for (const alias of entry.aliases) {
    CANONICAL_BY_LOOKUP.set(alias.toLowerCase(), entry);
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface CompiledSkillMatcher {
  entry: SkillEntry;
  patterns: RegExp[];
}

function buildPatternForTerm(term: string): RegExp {
  const escaped = escapeRegex(term);
  // Strict Go rule: avoid false positives on the common English verb "go"
  if (term === 'Go') {
    return /(?:^|[,/;•\-|(\s])Go(?=[,/;)|]|\s+(?:engineer|developer|programming|microservices|services|backend|api|lang))/;
  }
  const shortCaseSensitive = term.length <= 3 && term === term.toUpperCase();
  const flags = shortCaseSensitive ? '' : 'i';
  return new RegExp(`(?<![A-Za-z0-9+#.])${escaped}(?![A-Za-z0-9+#.])`, flags);
}

const COMPILED_MATCHERS: ReadonlyArray<CompiledSkillMatcher> = SKILL_DICTIONARY.map((entry) => ({
  entry,
  patterns: [entry.canonical, ...entry.aliases].map(buildPatternForTerm),
}));

const CATEGORY_TITLE_HINTS: ReadonlyArray<{ category: string; pattern: RegExp }> = [
  {
    category: 'software-engineering',
    pattern:
      /\b(software engineer|full[- ]?stack|backend|frontend|devops|sre|platform engineer|web developer|mobile developer|qa engineer|security engineer)\b/i,
  },
  {
    category: 'ai-training-data',
    pattern:
      /\b(ai trainer|ai evaluation|llm evaluation|rlhf|prompt engineer|data annotator|data annotation|model evaluation|rubric|linguistic annotat)\b/i,
  },
  {
    category: 'data-analytics',
    pattern:
      /\b(data analyst|data engineer|data scientist|analytics engineer|business intelligence|machine learning|ml engineer)\b/i,
  },
  {
    category: 'design',
    pattern:
      /\b(product designer|ux designer|ui designer|ui\/ux|design systems|ux researcher|visual designer|brand designer)\b/i,
  },
  {
    category: 'product',
    pattern: /\b(product manager|product lead|technical pm|product owner|product strategist)\b/i,
  },
  {
    category: 'marketing',
    pattern:
      /\b(growth marketer|product marketing|seo specialist|content marketing|lifecycle marketing|demand generation|performance marketing)\b/i,
  },
  {
    category: 'sales',
    pattern:
      /\b(account executive|sales development|sdr|bdr|customer success|solutions engineer|revenue operations|revops)\b/i,
  },
  {
    category: 'customer-support',
    pattern:
      /\b(customer support|technical support|support engineer|customer service|trust and safety|community moderator)\b/i,
  },
  {
    category: 'writing-content',
    pattern:
      /\b(technical writer|documentation engineer|content strategist|copy editor|copywriter|ux writer|medical writer|grant writer)\b/i,
  },
  {
    category: 'operations-admin',
    pattern:
      /\b(executive assistant|chief of staff|operations manager|people ops|technical recruiter|talent acquisition|project manager|virtual assistant)\b/i,
  },
  {
    category: 'finance-legal',
    pattern:
      /\b(bookkeeper|accountant|fractional cfo|controller|paralegal|legal counsel|privacy compliance|fp&a)\b/i,
  },
  {
    category: 'research-participant',
    pattern:
      /\b(research assistant|usability participant|user research participant|qualitative researcher|market researcher|policy researcher)\b/i,
  },
];

export interface MatchedSkill {
  canonical: string;
  category: string;
  weight: number;
}

export function findCanonicalSkills(rawText: string): MatchedSkill[] {
  if (!rawText || rawText.trim().length === 0) return [];
  const matches: MatchedSkill[] = [];
  const seen = new Set<string>();

  for (const compiled of COMPILED_MATCHERS) {
    if (compiled.patterns.some((rx) => rx.test(rawText))) {
      if (!seen.has(compiled.entry.canonical)) {
        seen.add(compiled.entry.canonical);
        matches.push({
          canonical: compiled.entry.canonical,
          category: compiled.entry.category,
          weight: compiled.entry.weight,
        });
      }
    }
  }

  return matches.sort((a, b) => b.weight - a.weight || a.canonical.localeCompare(b.canonical));
}

export function normalizeSkillName(rawSkill: string): string {
  const cleaned = rawSkill.trim();
  if (!cleaned) return '';
  const hit = CANONICAL_BY_LOOKUP.get(cleaned.toLowerCase());
  return hit ? hit.canonical : cleaned;
}

export function getSkillEntry(rawSkill: string): SkillEntry | null {
  const hit = CANONICAL_BY_LOOKUP.get(rawSkill.trim().toLowerCase());
  return hit ?? null;
}

export function getAllCanonicalSkillNames(): string[] {
  return SKILL_DICTIONARY.map((entry) => entry.canonical);
}

export function inferCategoriesFromSkills(
  matchedSkills: ReadonlyArray<MatchedSkill>,
  rawText: string,
): string[] {
  const scores = new Map<string, number>();

  for (const s of matchedSkills) {
    scores.set(s.category, (scores.get(s.category) ?? 0) + s.weight);
  }

  for (const hint of CATEGORY_TITLE_HINTS) {
    if (hint.pattern.test(rawText)) {
      scores.set(hint.category, (scores.get(hint.category) ?? 0) + 3.0);
    }
  }

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([cat]) => cat);
}
