import { neonConfig, Pool } from '@neondatabase/serverless';
import {
  applyJobActionTx,
  createPoolAdminExecutor,
  fetchAdminSnapshot,
  fetchCalibrationReport,
  manualAddJobTx,
  resolveReportTx,
  updateReferralTx,
  updateSourceTx,
  type AdminSqlExecutor,
} from '../../db/admin';
import { validateWorkerEnv, type RawEnvMap } from '../../env';
import type {
  AdminJobActionInput,
  AdminSnapshot,
  CalibrationReport,
  ManualAddInput,
  ResolveReportInput,
  UpdateReferralInput,
  UpdateSourceInput,
} from '../../schemas/admin';
import { AppError } from '../errors';
import {
  getPreviewCalibrationReport,
  getPreviewSnapshot,
  previewApplyJobAction,
  previewManualAddJob,
  previewResolveReport,
  previewUpdateReferral,
  previewUpdateSource,
} from './preview-store';

async function withAdminPool<T>(
  rawEnv: RawEnvMap,
  fn: (exec: AdminSqlExecutor) => Promise<T>,
): Promise<T> {
  const env = validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE']);
  if (!env.DATABASE_URL_ADMIN) {
    throw new AppError('SERVICE_UNAVAILABLE', 'Admin database is not configured.');
  }
  if (typeof WebSocket !== 'undefined') {
    neonConfig.webSocketConstructor = WebSocket;
  }
  const pool = new Pool({ connectionString: env.DATABASE_URL_ADMIN });
  try {
    await pool.query('SET statement_timeout = 8000');
    const exec = createPoolAdminExecutor(pool);
    return await fn(exec);
  } finally {
    await pool.end().catch(() => undefined);
  }
}

function shouldUsePreviewMockDb(rawEnv: RawEnvMap): { useMock: boolean; autoApprove: boolean } {
  const env = validateWorkerEnv(rawEnv, ['WORKER_ENV', 'ACCESS_MODE']);
  const autoApprove = env.AUTO_APPROVE_ENABLED === 'true';
  if (env.DATABASE_URL_ADMIN) {
    return { useMock: false, autoApprove };
  }
  if (env.WORKER_ENV === 'preview') {
    return { useMock: true, autoApprove };
  }
  throw new AppError('SERVICE_UNAVAILABLE', 'Admin database is not configured.');
}

export async function loadAdminSnapshot(rawEnv: RawEnvMap): Promise<AdminSnapshot> {
  const { useMock, autoApprove } = shouldUsePreviewMockDb(rawEnv);
  if (useMock) {
    return getPreviewSnapshot(autoApprove);
  }
  return withAdminPool(rawEnv, (exec) => fetchAdminSnapshot(exec, autoApprove));
}

export async function loadCalibrationReport(rawEnv: RawEnvMap): Promise<CalibrationReport> {
  const { useMock, autoApprove } = shouldUsePreviewMockDb(rawEnv);
  if (useMock) {
    return getPreviewCalibrationReport(autoApprove);
  }
  return withAdminPool(rawEnv, (exec) => fetchCalibrationReport(exec, autoApprove));
}

export async function performJobAction(
  rawEnv: RawEnvMap,
  jobId: string,
  actor: string,
  input: AdminJobActionInput,
  requestId?: string,
) {
  const { useMock } = shouldUsePreviewMockDb(rawEnv);
  if (useMock) {
    return previewApplyJobAction(jobId, actor, input);
  }
  return withAdminPool(rawEnv, (exec) => applyJobActionTx(exec, jobId, actor, input, requestId));
}

export async function performManualAdd(
  rawEnv: RawEnvMap,
  actor: string,
  input: ManualAddInput,
  requestId?: string,
) {
  const { useMock } = shouldUsePreviewMockDb(rawEnv);
  if (useMock) {
    return previewManualAddJob(actor, input);
  }
  return withAdminPool(rawEnv, (exec) => manualAddJobTx(exec, actor, input, requestId));
}

export async function performResolveReport(
  rawEnv: RawEnvMap,
  actor: string,
  input: ResolveReportInput,
  requestId?: string,
) {
  const { useMock } = shouldUsePreviewMockDb(rawEnv);
  if (useMock) {
    return previewResolveReport(actor, input);
  }
  return withAdminPool(rawEnv, (exec) => resolveReportTx(exec, actor, input, requestId));
}

export async function performUpdateSource(
  rawEnv: RawEnvMap,
  actor: string,
  input: UpdateSourceInput,
  requestId?: string,
) {
  const { useMock } = shouldUsePreviewMockDb(rawEnv);
  if (useMock) {
    previewUpdateSource(actor, input);
    return;
  }
  return withAdminPool(rawEnv, (exec) => updateSourceTx(exec, actor, input, requestId));
}

export async function performUpdateReferral(
  rawEnv: RawEnvMap,
  actor: string,
  input: UpdateReferralInput,
  requestId?: string,
) {
  const { useMock } = shouldUsePreviewMockDb(rawEnv);
  if (useMock) {
    previewUpdateReferral(actor, input);
    return;
  }
  return withAdminPool(rawEnv, (exec) => updateReferralTx(exec, actor, input, requestId));
}
