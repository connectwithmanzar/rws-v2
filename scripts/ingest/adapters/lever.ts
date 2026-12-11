import { z } from 'zod';
import { fetchJsonWithBackoff } from '../http';
import {
  canonicalContentHash,
  extractHoursRange,
  isRemotePosting,
  parseSalaryText,
  stripHtmlToPlainText,
} from '../remote-filter';
import type { AdapterDeps, RawPostingInput, SourceRecord } from '../types';
import { RawPostingInputSchema } from '../types';

const LeverPostingSchema = z.object({
  id: z.string().trim().min(1),
  text: z.string().trim().min(1),
  hostedUrl: z.url(),
  applyUrl: z.string().optional().nullable(),
  createdAt: z.number().optional().nullable(),
  workplaceType: z.string().optional().nullable(),
  categories: z
    .object({
      commitment: z.string().optional().nullable(),
      department: z.string().optional().nullable(),
      location: z.string().optional().nullable(),
      team: z.string().optional().nullable(),
      allLocations: z.array(z.string()).optional().default([]),
    })
    .optional()
    .nullable(),
  descriptionPlain: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  salaryRange: z
    .object({
      min: z.number().nonnegative().optional().nullable(),
      max: z.number().nonnegative().optional().nullable(),
      currency: z.string().optional().nullable(),
      interval: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
});

const LeverResponseSchema = z.array(LeverPostingSchema);

function mapLeverInterval(
  interval?: string | null,
): 'hour' | 'day' | 'week' | 'month' | 'year' | 'task' | 'project' | null {
  if (!interval) return null;
  const v = interval.toLowerCase();
  if (v.includes('hour')) return 'hour';
  if (v.includes('day')) return 'day';
  if (v.includes('week')) return 'week';
  if (v.includes('month')) return 'month';
  if (v.includes('year') || v.includes('annum')) return 'year';
  return null;
}

export async function fetchPostings(
  source: SourceRecord,
  deps: AdapterDeps = {},
): Promise<RawPostingInput[]> {
  if (!source.boardToken) {
    throw new Error(`Lever source "${source.name}" is missing board_token`);
  }

  const endpoint =
    source.baseUrl ??
    `https://api.lever.co/v0/postings/${encodeURIComponent(source.boardToken)}?mode=json`;
  const raw = await fetchJsonWithBackoff(endpoint, { deps });
  const parsed = LeverResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Malformed Lever response for "${source.boardToken}": ${parsed.error.issues[0]?.message ?? 'invalid'}`,
    );
  }

  const companyName = source.companyName ?? source.name;
  const out: RawPostingInput[] = [];

  for (const job of parsed.data) {
    if (!job.hostedUrl.startsWith('https://')) continue;
    const applyUrl =
      job.applyUrl && job.applyUrl.startsWith('https://') ? job.applyUrl : job.hostedUrl;

    const allLocs = job.categories?.allLocations ?? [];
    const locationText =
      job.categories?.location ?? (allLocs.length > 0 ? allLocs.join(', ') : null);

    if (
      !isRemotePosting({
        title: job.text,
        locationText,
        workplaceType: job.workplaceType ?? null,
        boardIsRemoteOnly: false,
      })
    ) {
      continue;
    }

    const descriptionText = job.descriptionPlain?.trim() || stripHtmlToPlainText(job.description);
    const hours = extractHoursRange(descriptionText);

    let payMin: number | null = job.salaryRange?.min ?? null;
    let payMax: number | null = job.salaryRange?.max ?? null;
    let currency: string | null =
      job.salaryRange?.currency && /^[A-Z]{3}$/i.test(job.salaryRange.currency)
        ? job.salaryRange.currency.toUpperCase()
        : null;
    let payPeriod = mapLeverInterval(job.salaryRange?.interval);

    if ((payMin === null && payMax === null) || !currency || !payPeriod) {
      const fromDesc = parseSalaryText(descriptionText.slice(0, 1500));
      payMin = fromDesc.payMin;
      payMax = fromDesc.payMax;
      currency = fromDesc.currency;
      payPeriod = fromDesc.payPeriod;
    } else if (payMin !== null && payMax !== null && payMax < payMin) {
      payMax = payMin;
    }

    const postedAt =
      typeof job.createdAt === 'number' && job.createdAt > 0 ? new Date(job.createdAt) : null;

    const tags = [job.categories?.team, job.categories?.department]
      .filter((t): t is string => Boolean(t && t.trim()))
      .map((t) => t.trim().slice(0, 40));

    const candidate = RawPostingInputSchema.safeParse({
      externalId: job.id.slice(0, 200),
      title: job.text.slice(0, 200),
      companyName: companyName.slice(0, 160),
      companyDomain: source.companyDomain ?? null,
      applyUrl: applyUrl.slice(0, 2000),
      sourceUrl: job.hostedUrl.slice(0, 2000),
      postedAt,
      locationText,
      workTypeHint: job.categories?.commitment ?? null,
      categoryHint: job.categories?.department ?? job.categories?.team ?? null,
      salaryText: null,
      payMin,
      payMax,
      currency,
      payPeriod,
      paySource: payMin !== null ? 'posting' : null,
      hoursMin: hours.hoursMin,
      hoursMax: hours.hoursMax,
      tags,
      descriptionText: descriptionText.slice(0, 50_000),
      rawPayload: {
        id: job.id,
        text: job.text,
        hostedUrl: job.hostedUrl,
        applyUrl,
        workplaceType: job.workplaceType ?? null,
        categories: job.categories ?? null,
        createdAt: job.createdAt ?? null,
        description_text: descriptionText.slice(0, 20_000),
      },
      contentHash: canonicalContentHash({
        title: job.text,
        companyName,
        applyUrl,
        locationText,
        salaryText: `${payMin ?? ''}-${payMax ?? ''}`,
        descriptionText,
      }),
    });

    if (candidate.success) {
      out.push(candidate.data);
    }
  }

  return out;
}
