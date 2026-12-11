import type { RawEnvMap } from '../../env';
import { publicDb } from '../../db/clients';
import { callLogClick, listCategories, listJobs } from '../../db/public';
import type { CategoryPublic, JobFilters, JobListResponse } from '../../schemas/jobs';
import type { ClickChannel } from '../../schemas/public-actions';
import { getRuntimeEnv } from '../runtime-env';
import { filterPreviewJobs, listPreviewCategories, trackPreviewClick } from './preview-jobs';

function shouldUsePreviewPublicFallback(rawEnv: RawEnvMap): boolean {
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

export async function loadPublicCategories(overrideEnv?: RawEnvMap): Promise<CategoryPublic[]> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return listPreviewCategories();
  }
  const db = publicDb(rawEnv);
  return listCategories(db);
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
