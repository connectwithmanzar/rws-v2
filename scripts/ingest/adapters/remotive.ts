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

const RemotiveJobSchema = z.object({
  id: z.union([z.number().int().positive(), z.string().trim().min(1)]),
  url: z.url(),
  title: z.string().trim().min(1),
  company_name: z.string().trim().min(1),
  category: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().default([]),
  job_type: z.string().optional().nullable(),
  publication_date: z.string().optional().nullable(),
  candidate_required_location: z.string().optional().nullable(),
  salary: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
});

const RemotiveResponseSchema = z.object({
  jobs: z.array(RemotiveJobSchema),
});

export async function fetchPostings(
  source: SourceRecord,
  deps: AdapterDeps = {},
): Promise<RawPostingInput[]> {
  const endpoint = source.baseUrl ?? 'https://remotive.com/api/remote-jobs';
  const raw = await fetchJsonWithBackoff(endpoint, { deps });
  const parsed = RemotiveResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Malformed Remotive response: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
  }

  const out: RawPostingInput[] = [];
  for (const job of parsed.data.jobs) {
    if (!job.url.startsWith('https://')) continue;
    const locationText = job.candidate_required_location ?? null;
    if (
      !isRemotePosting({
        title: job.title,
        locationText,
        boardIsRemoteOnly: true,
      })
    ) {
      continue;
    }

    const descriptionText = stripHtmlToPlainText(job.description);
    const parsedPay = parseSalaryText(job.salary);
    const hours = extractHoursRange(descriptionText);
    const postedAt =
      job.publication_date && !Number.isNaN(Date.parse(job.publication_date))
        ? new Date(job.publication_date)
        : null;

    const candidate = RawPostingInputSchema.safeParse({
      externalId: String(job.id).slice(0, 200),
      title: job.title.slice(0, 200),
      companyName: job.company_name.slice(0, 160),
      companyDomain: null,
      // Remotive terms require linking directly to the Remotive posting URL
      applyUrl: job.url.slice(0, 2000),
      sourceUrl: job.url.slice(0, 2000),
      postedAt,
      locationText,
      workTypeHint: job.job_type ?? null,
      categoryHint: job.category ?? null,
      salaryText: job.salary ?? null,
      payMin: parsedPay.payMin,
      payMax: parsedPay.payMax,
      currency: parsedPay.currency,
      payPeriod: parsedPay.payPeriod,
      paySource: parsedPay.payMin !== null ? 'source_api' : null,
      hoursMin: hours.hoursMin,
      hoursMax: hours.hoursMax,
      tags: job.tags
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 20),
      descriptionText: descriptionText.slice(0, 50_000),
      rawPayload: {
        id: job.id,
        url: job.url,
        title: job.title,
        company_name: job.company_name,
        category: job.category ?? null,
        job_type: job.job_type ?? null,
        publication_date: job.publication_date ?? null,
        candidate_required_location: locationText,
        salary: job.salary ?? null,
        description_text: descriptionText.slice(0, 20_000),
      },
      contentHash: canonicalContentHash({
        title: job.title,
        companyName: job.company_name,
        applyUrl: job.url,
        locationText,
        salaryText: job.salary,
        descriptionText,
      }),
    });

    if (candidate.success) {
      out.push(candidate.data);
    }
  }

  return out;
}
