import type { RawEnvMap } from '../../env';
import { publicDb } from '../../db/clients';
import { callLogClick, getReferralProgramBySlug, listReferralPrograms } from '../../db/public';
import type { JobPublic } from '../../schemas/jobs';
import type { ClickChannel } from '../../schemas/public-actions';
import type { ReferralProgramPublic } from '../../schemas/referrals';
import {
  getPreviewPublishedReferralBySlug,
  listPreviewPublishedReferrals,
  trackPreviewReferralClick,
} from '../admin/preview-store';
import { loadPublicJobs, shouldUsePreviewPublicFallback } from '../jobs/service';
import { getRuntimeEnv } from '../runtime-env';
import { getPreviewSampleReferrals } from './preview-sample';
import {
  EXCLUDED_REFERRAL_SLUGS,
  isReferralProgramPubliclyAllowed,
  sortReferralProgramsAlphabetical,
} from './sort';

export interface ReferralDirectoryLoadResult {
  programs: ReferralProgramPublic[];
  usingPreviewFallback: boolean;
}

export async function loadPublishedReferralPrograms(
  overrideEnv?: RawEnvMap,
): Promise<ReferralDirectoryLoadResult> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    const published = listPreviewPublishedReferrals().filter(isReferralProgramPubliclyAllowed);
    return {
      programs: sortReferralProgramsAlphabetical(published),
      usingPreviewFallback: true,
    };
  }

  const rows = await listReferralPrograms(publicDb(rawEnv));
  const safeRows = rows.filter(isReferralProgramPubliclyAllowed);
  return {
    programs: sortReferralProgramsAlphabetical(safeRows),
    usingPreviewFallback: false,
  };
}

export interface ReferralDetailData {
  program: ReferralProgramPublic;
  relatedJobs: JobPublic[];
  usingPreviewFallback: boolean;
}

export async function loadReferralProgramDetail(
  slug: string,
  overrideEnv?: RawEnvMap,
  options?: { allowPreviewSample?: boolean },
): Promise<ReferralDetailData | null> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug || EXCLUDED_REFERRAL_SLUGS.has(normalizedSlug)) {
    return null;
  }

  const rawEnv = getRuntimeEnv(overrideEnv);
  const usingPreview = shouldUsePreviewPublicFallback(rawEnv);

  let program: ReferralProgramPublic | null;
  if (usingPreview) {
    program = getPreviewPublishedReferralBySlug(slug);
    if (!program && options?.allowPreviewSample) {
      program = getPreviewSampleReferrals('long').find((item) => item.slug === slug) ?? null;
    }
  } else {
    program = await getReferralProgramBySlug(publicDb(rawEnv), slug);
  }

  if (!program || !isReferralProgramPubliclyAllowed(program)) {
    return null;
  }

  let relatedJobs: JobPublic[];
  try {
    const { data } = await loadPublicJobs(
      { company: program.companySlug, sort: 'newest', page: 1, pageSize: 6 },
      rawEnv,
    );
    relatedJobs = data.items;
  } catch {
    relatedJobs = [];
  }

  return {
    program,
    relatedJobs,
    usingPreviewFallback: usingPreview,
  };
}

export async function trackReferralClickAndGetTarget(
  input: {
    programId: string;
    channel: ClickChannel;
    country: string | null;
  },
  overrideEnv?: RawEnvMap,
): Promise<string | null> {
  const rawEnv = getRuntimeEnv(overrideEnv);
  if (shouldUsePreviewPublicFallback(rawEnv)) {
    return trackPreviewReferralClick(input.programId, input.channel, input.country);
  }

  // Also guard against excluded slugs even before/after DB lookup
  const targetUrl = await callLogClick(publicDb(rawEnv), {
    kind: 'referral_out',
    targetId: input.programId,
    channel: input.channel,
    country: input.country,
  });

  if (!targetUrl || !targetUrl.startsWith('https://')) {
    return null;
  }
  return targetUrl;
}
