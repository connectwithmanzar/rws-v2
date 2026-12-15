import type { RawEnvMap } from '../../env';
import { publicDb } from '../../db/clients';
import {
  callGetJobSlugDisposition,
  callLogClick,
  callReportJob,
  getCompanyBySlug,
  getJobById,
  getJobBySlug,
  listCategories,
  listJobs,
  listMatchIndexJobs,
  listPublicCompanies,
} from '../../db/public';
import type {
  CategoryPublic,
  CompanyPublic,
  JobFilters,
  JobListResponse,
  JobPublic,
  WorkType,
} from '../../schemas/jobs';
import { MatchIndexItemSchema, type MatchIndexItem } from '../../schemas/match';
import type { ClickChannel, ReportInput } from '../../schemas/public-actions';
import { normalizePayToUsdHourly } from '../match/pay';
import { getRuntimeEnv } from '../runtime-env';
import {
  filterPreviewJobs,
  getAllPreviewJobs,
  getPreviewCompanyBySlug,
  getPreviewJobById,
  getPreviewJobDisposition,
  listPreviewCategories,
  listPreviewCompanies,
  submitPreviewReport,
  trackPreviewClick,
} from './preview-jobs';

export function shouldUsePreviewPublicFallback(rawEnv: RawEnvMap): boolean {
  const hasPublicDb =
    typeof rawEnv.DATABASE_URL_PUBLIC === 'string' && rawEnv.DATABASE_URL_PUBLIC.trim().length > 0;
  // TODO(secret DATABASE_URL_PUBLIC): preview fallback applies ONLY when WORKER_ENV=preview and DATABASE_URL_PUBLIC is absent.
  return !hasPublicDb && rawEnv.WORKER_ENV === 'preview';
}

export async function loadPublicJobs(
  filters: JobFilters,
  overrideEnv?: RawEnvMap,
): Promise<{ data: JobListResponse; isPreviewSampleFallback: boolean }> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return {
      data: filterPreviewJobs(filters),
      isPreviewSampleFallback: true,
    };
  }
  const db = publicDb(rawEnv);
  const data = await listJobs(db, filters);
  return { data, isPreviewSampleFallback: false };
}

export async function loadMatchIndexRoles(
  overrideEnv?: RawEnvMap,
): Promise<{ items: MatchIndexItem[]; isPreviewSampleFallback: boolean }> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  const usingFallback = shouldUsePreviewPublicFallback(rawEnv);
  const sourceJobs = usingFallback
    ? getAllPreviewJobs()
    : await listMatchIndexJobs(publicDb(rawEnv), 150);

  const items = sourceJobs.map((job) =>
    MatchIndexItemSchema.parse({
      id: job.id,
      slug: job.slug,
      title: job.title,
      summary: job.summary ? job.summary.slice(0, 160) : null,
      workType: job.workType,
      seniority: job.seniority,
      skills: job.skills.slice(0, 12),
      hoursMin: job.hoursMin,
      hoursMax: job.hoursMax,
      locationPolicy: job.locationPolicy,
      allowedCountries: job.allowedCountries,
      allowedRegions: job.allowedRegions,
      tzMinOffset: job.tzMinOffset,
      tzMaxOffset: job.tzMaxOffset,
      payMin: job.payMin,
      payMax: job.payMax,
      currency: job.currency,
      payPeriod: job.payPeriod,
      payUsdHourlyMin: normalizePayToUsdHourly(job.payMin, job.currency, job.payPeriod),
      payUsdHourlyMax: normalizePayToUsdHourly(job.payMax, job.currency, job.payPeriod),
      postedAt: job.postedAt,
      approvedAt: job.approvedAt,
      linkCheckedAt: job.linkCheckedAt,
      companyId: job.companyId,
      companySlug: job.companySlug,
      companyName: job.companyName,
      companyTier: job.companyTier,
      categorySlug: job.categorySlug,
      categoryName: job.categoryName,
      sourceName: job.sourceName,
      sourceKind: job.sourceKind,
      sourceAttribution:
        job.sourceAttribution && job.sourceAttribution !== `Found on ${job.sourceName}`
          ? job.sourceAttribution
          : null,
    }),
  );

  return {
    items,
    isPreviewSampleFallback: usingFallback,
  };
}

export async function loadPublicCategories(overrideEnv?: RawEnvMap): Promise<CategoryPublic[]> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return listPreviewCategories();
  }
  const db = publicDb(rawEnv);
  return listCategories(db);
}

export async function loadPublicCompanies(
  limit = 200,
  overrideEnv?: RawEnvMap,
): Promise<{ companies: CompanyPublic[]; isPreviewSampleFallback: boolean }> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return {
      companies: listPreviewCompanies().slice(0, limit),
      isPreviewSampleFallback: true,
    };
  }
  const db = publicDb(rawEnv);
  const companies = await listPublicCompanies(db, limit);
  return { companies, isPreviewSampleFallback: false };
}

export type RolePageData =
  | {
      kind: 'live';
      job: JobPublic;
      similarJobs: JobPublic[];
      isPreviewSampleFallback: boolean;
    }
  | {
      kind: 'gone';
      title: string | null;
      categorySlug: string | null;
      categoryName: string | null;
      workType: WorkType | null;
      similarJobs: JobPublic[];
      isPreviewSampleFallback: boolean;
    }
  | {
      kind: 'missing';
      isPreviewSampleFallback: boolean;
    };

async function findSimilarLiveRoles(
  params: {
    excludeId?: string;
    categorySlug: string | null;
    workType: WorkType | null;
  },
  overrideEnv?: RawEnvMap,
): Promise<JobPublic[]> {
  const primary = await loadPublicJobs(
    {
      category: params.categorySlug ?? undefined,
      workType: params.categorySlug ? undefined : (params.workType ?? undefined),
      sort: 'newest',
      page: 1,
      pageSize: 6,
    },
    overrideEnv,
  );
  const filtered = primary.data.items.filter((j) => j.id !== params.excludeId);
  if (filtered.length >= 4) {
    return filtered.slice(0, 4);
  }
  const fallback = await loadPublicJobs({ sort: 'newest', page: 1, pageSize: 8 }, overrideEnv);
  const seen = new Set(filtered.map((j) => j.id));
  if (params.excludeId) seen.add(params.excludeId);
  const combined = [...filtered];
  for (const item of fallback.data.items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    combined.push(item);
    if (combined.length >= 4) break;
  }
  return combined;
}

export async function loadRolePageData(
  slug: string,
  overrideEnv?: RawEnvMap,
): Promise<RolePageData> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    const disp = getPreviewJobDisposition(slug);
    if (disp.kind === 'live') {
      const similarJobs = await findSimilarLiveRoles(
        {
          excludeId: disp.job.id,
          categorySlug: disp.job.categorySlug,
          workType: disp.job.workType,
        },
        rawEnv,
      );
      return {
        kind: 'live',
        job: disp.job,
        similarJobs,
        isPreviewSampleFallback: true,
      };
    }
    if (disp.kind === 'gone') {
      const similarJobs = await findSimilarLiveRoles(
        {
          categorySlug: disp.categorySlug,
          workType: disp.workType,
        },
        rawEnv,
      );
      return {
        kind: 'gone',
        title: disp.title,
        categorySlug: disp.categorySlug,
        categoryName: disp.categoryName,
        workType: disp.workType,
        similarJobs,
        isPreviewSampleFallback: true,
      };
    }
    return { kind: 'missing', isPreviewSampleFallback: true };
  }

  const db = publicDb(rawEnv);
  const liveJob = await getJobBySlug(db, slug);
  if (liveJob) {
    const similarJobs = await findSimilarLiveRoles(
      {
        excludeId: liveJob.id,
        categorySlug: liveJob.categorySlug,
        workType: liveJob.workType,
      },
      rawEnv,
    );
    return {
      kind: 'live',
      job: liveJob,
      similarJobs,
      isPreviewSampleFallback: false,
    };
  }

  const disp = await callGetJobSlugDisposition(db, slug);
  if (disp.outcome === 'gone') {
    const similarJobs = await findSimilarLiveRoles(
      {
        categorySlug: disp.categorySlug,
        workType: disp.workType,
      },
      rawEnv,
    );
    return {
      kind: 'gone',
      title: disp.title,
      categorySlug: disp.categorySlug,
      categoryName: disp.categoryName,
      workType: disp.workType,
      similarJobs,
      isPreviewSampleFallback: false,
    };
  }

  return { kind: 'missing', isPreviewSampleFallback: false };
}

export async function loadCompanyPageData(
  slug: string,
  overrideEnv?: RawEnvMap,
): Promise<{
  company: CompanyPublic;
  roles: JobPublic[];
  isPreviewSampleFallback: boolean;
} | null> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    const res = getPreviewCompanyBySlug(slug);
    return res ? { ...res, isPreviewSampleFallback: true } : null;
  }
  const db = publicDb(rawEnv);
  const res = await getCompanyBySlug(db, slug);
  return res ? { ...res, isPreviewSampleFallback: false } : null;
}

export async function loadPublicJobById(
  id: string,
  overrideEnv?: RawEnvMap,
): Promise<{ job: JobPublic | null; isPreviewSampleFallback: boolean }> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return {
      job: getPreviewJobById(id),
      isPreviewSampleFallback: true,
    };
  }
  const db = publicDb(rawEnv);
  const job = await getJobById(db, id);
  return { job, isPreviewSampleFallback: false };
}

export async function submitPublicJobReport(
  input: ReportInput,
  overrideEnv?: RawEnvMap,
): Promise<string> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return submitPreviewReport(input);
  }
  const db = publicDb(rawEnv);
  return callReportJob(db, input);
}

export async function trackApplyClickAndGetTarget(
  params: {
    jobId: string;
    channel: ClickChannel;
    country: string | null;
  },
  overrideEnv?: RawEnvMap,
): Promise<string | null> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return trackPreviewClick(params.jobId, params.channel, params.country);
  }
  const db = publicDb(rawEnv);
  return callLogClick(db, {
    kind: 'apply_out',
    targetId: params.jobId,
    channel: params.channel,
    country: params.country,
  });
}
