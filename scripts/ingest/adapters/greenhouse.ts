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

const GreenhouseJobSchema = z.object({
  id: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  title: z.string().trim().min(1),
  absolute_url: z.url(),
  location: z
    .object({
      name: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
  updated_at: z.string().optional().nullable(),
  first_published: z.string().optional().nullable(),
  content: z.string().optional().nullable(),
  departments: z
    .array(z.object({ name: z.string().optional().nullable() }))
    .optional()
    .default([]),
  pay_input_ranges: z
    .array(
      z.object({
        min_cents: z.number().nonnegative().optional().nullable(),
        max_cents: z.number().nonnegative().optional().nullable(),
        currency_type: z.string().optional().nullable(),
        title: z.string().optional().nullable(),
      }),
    )
    .optional()
    .default([]),
});

const GreenhouseResponseSchema = z.object({
  jobs: z.array(GreenhouseJobSchema),
});

export async function fetchPostings(
  source: SourceRecord,
  deps: AdapterDeps = {},
): Promise<RawPostingInput[]> {
  if (!source.boardToken) {
    throw new Error(`Greenhouse source "${source.name}" is missing board_token`);
  }

  const endpoint =
    source.baseUrl ??
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(source.boardToken)}/jobs?content=true`;
  const raw = await fetchJsonWithBackoff(endpoint, { deps });
  const parsed = GreenhouseResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Malformed Greenhouse response for "${source.boardToken}": ${parsed.error.issues[0]?.message ?? 'invalid'}`,
    );
  }

  const companyName = source.companyName ?? source.name;
  const out: RawPostingInput[] = [];

  for (const job of parsed.data.jobs) {
    if (!job.absolute_url.startsWith('https://')) continue;
    const locationText = job.location?.name ?? null;
    if (
      !isRemotePosting({
        title: job.title,
        locationText,
        boardIsRemoteOnly: false,
      })
    ) {
      continue;
    }

    const descriptionText = stripHtmlToPlainText(job.content);
    const hours = extractHoursRange(descriptionText);
    const deptName = job.departments.find((d) => d.name)?.name ?? null;

    let payMin: number | null;
    let payMax: number | null;
    let currency: string | null;
    let payPeriod: 'year' | 'hour' | 'day' | 'week' | 'month' | 'task' | 'project' | null;

    const firstRange = job.pay_input_ranges.find(
      (r) => typeof r.min_cents === 'number' || typeof r.max_cents === 'number',
    );
    if (firstRange && firstRange.currency_type && /^[A-Z]{3}$/i.test(firstRange.currency_type)) {
      payMin =
        typeof firstRange.min_cents === 'number' ? Math.round(firstRange.min_cents / 100) : null;
      payMax =
        typeof firstRange.max_cents === 'number' ? Math.round(firstRange.max_cents / 100) : null;
      currency = firstRange.currency_type.toUpperCase();
      payPeriod = payMin !== null && payMin < 500 ? 'hour' : 'year';
    } else {
      const fromText = parseSalaryText(descriptionText.slice(0, 1500));
      payMin = fromText.payMin;
      payMax = fromText.payMax;
      currency = fromText.currency;
      payPeriod = fromText.payPeriod;
    }

    const dateRaw = job.first_published ?? job.updated_at;
    const postedAt = dateRaw && !Number.isNaN(Date.parse(dateRaw)) ? new Date(dateRaw) : null;

    const candidate = RawPostingInputSchema.safeParse({
      externalId: String(job.id).slice(0, 200),
      title: job.title.slice(0, 200),
      companyName: companyName.slice(0, 160),
      companyDomain: source.companyDomain ?? null,
      applyUrl: job.absolute_url.slice(0, 2000),
      sourceUrl: job.absolute_url.slice(0, 2000),
      postedAt,
      locationText,
      workTypeHint: deptName,
      categoryHint: deptName,
      salaryText: null,
      payMin,
      payMax,
      currency,
      payPeriod,
      paySource: payMin !== null ? 'posting' : null,
      hoursMin: hours.hoursMin,
      hoursMax: hours.hoursMax,
      tags: deptName ? [deptName.slice(0, 40)] : [],
      descriptionText: descriptionText.slice(0, 50_000),
      rawPayload: {
        id: job.id,
        title: job.title,
        absolute_url: job.absolute_url,
        location: locationText,
        updated_at: job.updated_at ?? null,
        first_published: job.first_published ?? null,
        department: deptName,
        description_text: descriptionText.slice(0, 20_000),
      },
      contentHash: canonicalContentHash({
        title: job.title,
        companyName,
        applyUrl: job.absolute_url,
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
