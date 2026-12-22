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

const AshbyJobSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  jobUrl: z.url(),
  applyUrl: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  secondaryLocations: z
    .array(z.object({ location: z.string().optional().nullable() }))
    .optional()
    .default([]),
  isRemote: z.boolean().optional().nullable(),
  workplaceType: z.string().optional().nullable(),
  employmentType: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  team: z.string().optional().nullable(),
  publishedAt: z.string().optional().nullable(),
  descriptionPlain: z.string().optional().nullable(),
  descriptionHtml: z.string().optional().nullable(),
  compensation: z
    .object({
      compensationTierSummary: z.string().optional().nullable(),
      scrapeableCompensationSalarySummary: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
});

const AshbyResponseSchema = z.object({
  jobs: z.array(AshbyJobSchema),
});

export async function fetchPostings(
  source: SourceRecord,
  deps: AdapterDeps = {},
): Promise<RawPostingInput[]> {
  if (!source.boardToken) {
    throw new Error(`Ashby source "${source.name}" is missing board_token`);
  }

  const endpoint =
    source.baseUrl ??
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(source.boardToken)}?includeCompensation=true`;
  const raw = await fetchJsonWithBackoff(endpoint, { deps });
  const parsed = AshbyResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Malformed Ashby response for "${source.boardToken}": ${parsed.error.issues[0]?.message ?? 'invalid'}`,
    );
  }

  const companyName = source.companyName ?? source.name;
  const out: RawPostingInput[] = [];

  for (const job of parsed.data.jobs) {
    if (!job.jobUrl.startsWith('https://')) continue;
    const applyUrl =
      job.applyUrl && job.applyUrl.startsWith('https://') ? job.applyUrl : job.jobUrl;
    const secondary = job.secondaryLocations
      .map((s) => s.location)
      .filter((s): s is string => Boolean(s));
    const locationText = [job.location, ...secondary].filter(Boolean).join(', ') || null;

    if (
      !isRemotePosting({
        title: job.title,
        locationText,
        workplaceType: job.workplaceType ?? null,
        isRemoteFlag: job.isRemote ?? null,
        boardIsRemoteOnly: false,
      })
    ) {
      continue;
    }

    const descriptionText =
      job.descriptionPlain?.trim() || stripHtmlToPlainText(job.descriptionHtml);
    const hours = extractHoursRange(descriptionText);

    const compText =
      job.compensation?.scrapeableCompensationSalarySummary ??
      job.compensation?.compensationTierSummary ??
      null;
    const parsedPay = parseSalaryText(compText ?? descriptionText.slice(0, 1500));

    const postedAt =
      job.publishedAt && !Number.isNaN(Date.parse(job.publishedAt))
        ? new Date(job.publishedAt)
        : null;

    const tags = [job.department, job.team]
      .filter((t): t is string => Boolean(t && t.trim()))
      .map((t) => t.trim().slice(0, 40));

    const candidate = RawPostingInputSchema.safeParse({
      externalId: job.id.slice(0, 200),
      title: job.title.slice(0, 200),
      companyName: companyName.slice(0, 160),
      companyDomain: source.companyDomain ?? null,
      applyUrl: applyUrl.slice(0, 2000),
      sourceUrl: job.jobUrl.slice(0, 2000),
      postedAt,
      locationText,
      workTypeHint: job.employmentType ?? null,
      categoryHint: job.department ?? job.team ?? null,
      salaryText: compText,
      payMin: parsedPay.payMin,
      payMax: parsedPay.payMax,
      currency: parsedPay.currency,
      payPeriod: parsedPay.payPeriod,
      paySource: parsedPay.payMin !== null ? 'posting' : null,
      hoursMin: hours.hoursMin,
      hoursMax: hours.hoursMax,
      tags,
      descriptionText: descriptionText.slice(0, 50_000),
      rawPayload: {
        id: job.id,
        title: job.title,
        jobUrl: job.jobUrl,
        applyUrl,
        location: locationText,
        isRemote: job.isRemote ?? null,
        workplaceType: job.workplaceType ?? null,
        employmentType: job.employmentType ?? null,
        department: job.department ?? null,
        publishedAt: job.publishedAt ?? null,
        compensation: compText,
        description_text: descriptionText.slice(0, 20_000),
      },
      contentHash: canonicalContentHash({
        title: job.title,
        companyName,
        applyUrl,
        locationText,
        salaryText: compText,
        descriptionText,
      }),
    });

    if (candidate.success) {
      out.push(candidate.data);
    }
  }

  return out;
}
