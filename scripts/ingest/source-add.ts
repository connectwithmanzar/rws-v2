import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { workerDb } from '../lib/workerDb';
import type { WorkerSqlExecutor } from './normalise';
import { slugify } from './remote-filter';
import type { SourceKind } from './types';

export const AddBoardInputSchema = z.object({
  kind: z.enum(['greenhouse', 'lever', 'ashby', 'greenhouse_board', 'lever_board', 'ashby_board']),
  company: z.string().trim().min(1).max(160),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
  token: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{1,120}$/),
  trust: z.coerce.number().int().min(0).max(5).default(4),
  allowListed: z.boolean().default(false),
  termsNotes: z.string().trim().max(500).optional(),
});
export type AddBoardInput = z.infer<typeof AddBoardInputSchema>;

function normalizeBoardKind(
  kind: AddBoardInput['kind'],
): Extract<SourceKind, 'greenhouse_board' | 'lever_board' | 'ashby_board'> {
  switch (kind) {
    case 'greenhouse':
    case 'greenhouse_board':
      return 'greenhouse_board';
    case 'lever':
    case 'lever_board':
      return 'lever_board';
    case 'ashby':
    case 'ashby_board':
      return 'ashby_board';
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

function defaultBoardApiUrl(
  kind: 'greenhouse_board' | 'lever_board' | 'ashby_board',
  token: string,
): string {
  switch (kind) {
    case 'greenhouse_board':
      return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`;
    case 'lever_board':
      return `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`;
    case 'ashby_board':
      return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}?includeCompensation=true`;
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export async function addAtsSource(
  db: WorkerSqlExecutor,
  rawInput: AddBoardInput,
): Promise<{ companyId: string; sourceId: string; kind: string; token: string }> {
  const input = AddBoardInputSchema.parse(rawInput);
  const kind = normalizeBoardKind(input.kind);
  const companySlug = slugify(input.company, 80);

  let companyId: string | undefined;
  const existingCompany = await db.query<{ id: string }>(
    `SELECT id FROM public.companies
     WHERE (domain = $1 OR slug = $2) AND deleted_at IS NULL
     LIMIT 1`,
    [input.domain, companySlug],
  );
  companyId = existingCompany.rows[0]?.id;

  if (!companyId) {
    const insertedComp = await db.query<{ id: string }>(
      `INSERT INTO public.companies (name, slug, domain, website_url, verification_tier)
       VALUES ($1, $2, $3, $4, 'B')
       RETURNING id`,
      [input.company, companySlug, input.domain, `https://${input.domain}`],
    );
    companyId = insertedComp.rows[0]?.id;
  }
  if (!companyId) {
    throw new Error(`Failed to resolve company for "${input.company}"`);
  }

  const existingSource = await db.query<{ id: string }>(
    `SELECT id FROM public.sources
     WHERE kind = $1 AND board_token = $2 AND deleted_at IS NULL
     LIMIT 1`,
    [kind, input.token],
  );
  if (existingSource.rows[0]?.id) {
    return { companyId, sourceId: existingSource.rows[0].id, kind, token: input.token };
  }

  const baseUrl = defaultBoardApiUrl(kind, input.token);
  const sourceName = `${input.company} (${kind.replace('_board', '')})`.slice(0, 120);
  const insertedSrc = await db.query<{ id: string }>(
    `INSERT INTO public.sources (
       name, kind, company_id, board_token, base_url, terms_checked_at,
       terms_notes, license_mode, attribution_text, trust, allow_listed, poll_hours, min_delay_hours, enabled
     ) VALUES (
       $1, $2, $3, $4, $5, CURRENT_DATE,
       $6, 'summary_link', NULL, $7, $8, 6, 0, true
     )
     RETURNING id`,
    [
      sourceName,
      kind,
      companyId,
      input.token,
      baseUrl,
      input.termsNotes ?? `Direct employer ATS board (${kind})`,
      input.trust,
      input.allowListed,
    ],
  );
  const sourceId = insertedSrc.rows[0]?.id;
  if (!sourceId) {
    throw new Error(`Failed to insert source for "${input.company}"`);
  }

  return { companyId, sourceId, kind, token: input.token };
}

function parseCliArgs(argv: string[]): {
  seedStarter: boolean;
  target?: 'main' | 'preview';
  board?: Partial<AddBoardInput>;
} {
  const flags = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg || !arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      flags.set(key, next);
      i++;
    } else {
      flags.set(key, true);
    }
  }

  const targetVal = flags.get('target');
  const target = targetVal === 'main' || targetVal === 'preview' ? targetVal : undefined;
  const seedStarter = flags.get('seed-starter') === true;

  if (seedStarter) {
    return { seedStarter: true, target };
  }

  return {
    seedStarter: false,
    target,
    board: {
      kind: flags.get('kind') as AddBoardInput['kind'],
      company: String(flags.get('company') ?? ''),
      domain: String(flags.get('domain') ?? ''),
      token: String(flags.get('token') ?? ''),
      allowListed: flags.get('allow-listed') === true,
      termsNotes:
        typeof flags.get('terms-notes') === 'string' ? String(flags.get('terms-notes')) : undefined,
    },
  };
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  const handle = await workerDb({ target: parsed.target });
  try {
    if (parsed.seedStarter) {
      const filePath = path.resolve(process.cwd(), 'scripts/ingest/starter-boards.json');
      const rawJson = JSON.parse(await fs.readFile(filePath, 'utf8')) as unknown;
      const boards = z.array(AddBoardInputSchema).parse(rawJson);
      for (const b of boards) {
        const res = await addAtsSource(handle.pool, b);
        console.log(`ready ${res.kind} token=${res.token} sourceId=${res.sourceId}`);
      }
      console.log(
        `Seeded/verified ${boards.length} starter ATS boards on target=${handle.target}.`,
      );
      return;
    }

    if (!parsed.board) {
      throw new Error('Provide --kind, --company, --domain, --token or --seed-starter');
    }
    const res = await addAtsSource(handle.pool, AddBoardInputSchema.parse(parsed.board));
    console.log(`Added/verified source ${res.kind} token=${res.token} sourceId=${res.sourceId}`);
  } finally {
    await handle.close();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : 'source:add failed');
    process.exit(1);
  });
}
