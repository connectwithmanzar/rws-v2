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

const RemoteOkJobSchema = z.object({
  id: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  slug: z.string().optional(),
  position: z.string().trim().min(1),
  company: z.string().trim().min(1),
  location: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().default([]),
  url: z.url(),
  apply_url: z.string().optional().nullable(),
  date: z.string().optional().nullable(),
  epoch: z.union([z.number(), z.string()]).optional().nullable(),
  salary_min: z.number().nonnegative().optional().nullable(),
  salary_max: z.number().nonnegative().optional().nullable(),
  description: z.string().optional().nullable(),
});

const RemoteOkLegalNoticeSchema = z.looseObject({
  legal: z.string(),
});

const RemoteOkArraySchema = z.array(z.unknown()).min(1);

export async function fetchPostings(
  source: SourceRecord,
  deps: AdapterDeps = {},
): Promise<RawPostingInput[]> {
  const endpoint = source.baseUrl ?? 'https://remoteok.com/api';
  const raw = await fetchJsonWithBackoff(endpoint, { deps });
  const arr = RemoteOkArraySchema.safeParse(raw);
  if (!arr.success) {
    throw new Error('Malformed Remote OK response: expected non-empty JSON array');
  }

  const out: RawPostingInput[] = [];
  for (let i = 0; i < arr.data.length; i++) {
    const entry = arr.data[i];
    if (i === 0 && RemoteOkLegalNoticeSchema.safeParse(entry).success) {
      continue;
    }

    const parsed = RemoteOkJobSchema.safeParse(entry);
    if (!parsed.success) {
      throw new Error(
        `Malformed Remote OK item at index ${i}: ${parsed.error.issues[0]?.message ?? 'invalid'}`,
      );
    }
    const job = parsed.data;
    if (!job.url.startsWith('https://')) continue;

    const applyUrl =
      job.apply_url && job.apply_url.startsWith('https://') ? job.apply_url : job.url;
    const locationText = job.location ?? null;
    if (
      !isRemotePosting({
        title: job.position,
        locationText,
        boardIsRemoteOnly: true,
      })
    ) {
      continue;
    }

    const descriptionText = stripHtmlToPlainText(job.description);
    const hours = extractHoursRange(descriptionText);

    let payMin: number | null =
      typeof job.salary_min === 'number' && job.salary_min > 0 ? job.salary_min : null;
    let payMax: number | null =
      typeof job.salary_max === 'number' && job.salary_max > 0 ? job.salary_max : null;
    let currency: string | null = payMin !== null || payMax !== null ? 'USD' : null;
    let payPeriod: 'year' | 'hour' | 'day' | 'week' | 'month' | 'task' | 'project' | null =
      payMin !== null || payMax !== null ? 'year' : null;

    if (payMin === null && payMax === null) {
      const fromDesc = parseSalaryText(descriptionText.slice(0, 600));
      payMin = fromDesc.payMin;
      payMax = fromDesc.payMax;
      currency = fromDesc.currency;
      payPeriod = fromDesc.payPeriod;
    } else if (payMin !== null && payMax !== null && payMax < payMin) {
      payMax = payMin;
    }

    let postedAt: Date | null = null;
    if (job.date && !Number.isNaN(Date.parse(job.date))) {
      postedAt = new Date(job.date);
    } else if (job.epoch !== undefined && job.epoch !== null) {
      const epochNum = Number(job.epoch);
      if (Number.isFinite(epochNum) && epochNum > 0) {
        postedAt = new Date(epochNum * 1000);
      }
    }

    const candidate = RawPostingInputSchema.safeParse({
      externalId: String(job.id).slice(0, 200),
      title: job.position.slice(0, 200),
      companyName: job.company.slice(0, 160),
      companyDomain: null,
      applyUrl: applyUrl.slice(0, 2000),
      sourceUrl: job.url.slice(0, 2000),
      postedAt,
      locationText,
      workTypeHint: job.tags.join(' '),
      categoryHint: job.tags[0] ?? null,
      salaryText:
        payMin !== null ? `$${payMin}${payMax ? `-${payMax}` : ''} ${payPeriod ?? 'year'}` : null,
      payMin,
      payMax,
      currency,
      payPeriod,
      paySource: payMin !== null ? 'source_api' : null,
      hoursMin: hours.hoursMin,
      hoursMax: hours.hoursMax,
      tags: job.tags
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 20),
      descriptionText: descriptionText.slice(0, 50_000),
      // Explicitly omit company_logo / logo fields per Remote OK terms (no logo)
      rawPayload: {
        id: job.id,
        url: job.url,
        apply_url: applyUrl,
        position: job.position,
        company: job.company,
        location: locationText,
        tags: job.tags,
        date: job.date ?? null,
        salary_min: payMin,
        salary_max: payMax,
        description_text: descriptionText.slice(0, 20_000),
      },
      contentHash: canonicalContentHash({
        title: job.position,
        companyName: job.company,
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
