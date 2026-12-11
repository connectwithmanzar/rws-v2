import type { RawEnvMap } from '../../env';
import { publicDb } from '../../db/clients';
import { getLandingMetrics, listHoursRoles, listJobs } from '../../db/public';
import type { JobPublic } from '../../schemas/jobs';
import type { ReferralProgramPublic } from '../../schemas/referrals';
import { getAllPreviewJobs } from '../jobs/preview-jobs';
import { shouldUsePreviewPublicFallback } from '../jobs/service';
import { loadPublishedReferralPrograms } from '../referrals/service';
import { getRuntimeEnv } from '../runtime-env';

export interface LandingSnapshot {
  totalLiveRoles: number;
  payStatedPct: number | null;
  lastUpdatedAt: string | null;
  latestRoles: JobPublic[];
  hoursRoles: JobPublic[];
  aiTrainingRoles: JobPublic[];
  publishedReferrals: ReferralProgramPublic[];
  isPreviewSampleFallback: boolean;
}

function pickPreviewHoursRoles(jobs: ReadonlyArray<JobPublic>, limit: number): JobPublic[] {
  const candidates = jobs.filter(
    (job) =>
      (job.tzMinOffset !== null && job.tzMaxOffset !== null) ||
      job.hoursMin !== null ||
      job.hoursMax !== null,
  );
  return candidates
    .slice()
    .sort((a, b) => {
      const aHasTz = a.tzMinOffset !== null && a.tzMaxOffset !== null ? 1 : 0;
      const bHasTz = b.tzMinOffset !== null && b.tzMaxOffset !== null ? 1 : 0;
      if (bHasTz !== aHasTz) return bHasTz - aHasTz;
      return String(b.approvedAt ?? b.updatedAt).localeCompare(String(a.approvedAt ?? a.updatedAt));
    })
    .slice(0, limit);
}

export async function loadLandingSnapshot(overrideEnv?: RawEnvMap): Promise<LandingSnapshot> {
  const rawEnv = getRuntimeEnv(overrideEnv);

  if (shouldUsePreviewPublicFallback(rawEnv)) {
    const allPreview = getAllPreviewJobs()
      .slice()
      .sort((a, b) =>
        String(b.approvedAt ?? b.updatedAt).localeCompare(String(a.approvedAt ?? a.updatedAt)),
      );
    const totalLiveRoles = allPreview.length;
    const payStatedCount = allPreview.filter((j) => j.payMin !== null || j.payMax !== null).length;
    const payStatedPct =
      totalLiveRoles > 0 ? Math.round((payStatedCount / totalLiveRoles) * 100) : null;
    const lastUpdatedAt =
      totalLiveRoles > 0 ? (allPreview[0]?.approvedAt ?? allPreview[0]?.updatedAt ?? null) : null;
    const referralData = await loadPublishedReferralPrograms(rawEnv);

    return {
      totalLiveRoles,
      payStatedPct,
      lastUpdatedAt,
      latestRoles: allPreview.slice(0, 6),
      hoursRoles: pickPreviewHoursRoles(allPreview, 4),
      aiTrainingRoles: allPreview.filter((j) => j.workType === 'ai_training').slice(0, 3),
      publishedReferrals: referralData.programs.slice(0, 2),
      isPreviewSampleFallback: true,
    };
  }

  const db = publicDb(rawEnv);
  const [metrics, latestRes, hoursRoles, aiRes, referralRes] = await Promise.all([
    getLandingMetrics(db),
    listJobs(db, { page: 1, pageSize: 6, sort: 'newest' }),
    listHoursRoles(db, 4),
    listJobs(db, { page: 1, pageSize: 3, sort: 'newest', workTypes: ['ai_training'] }),
    loadPublishedReferralPrograms(rawEnv),
  ]);

  return {
    totalLiveRoles: metrics.totalLiveRoles,
    payStatedPct: metrics.payStatedPct,
    lastUpdatedAt: metrics.lastUpdatedAt,
    latestRoles: latestRes.items,
    hoursRoles,
    aiTrainingRoles: aiRes.items,
    publishedReferrals: referralRes.programs.slice(0, 2),
    isPreviewSampleFallback: false,
  };
}
