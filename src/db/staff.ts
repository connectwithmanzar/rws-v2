import { sql } from 'drizzle-orm';
import { mapDbError } from '../lib/errors';
import { CalibrationStatusSchema, type CalibrationStatus } from '../schemas';
import type { QueryableDb } from './clients';

export async function getCalibrationStatus(db: QueryableDb): Promise<CalibrationStatus> {
  try {
    const res = await db.execute(
      sql`SELECT decisions, agreement, human_approvals FROM public.calibration_status LIMIT 1`,
    );
    const row = res.rows[0] ?? { decisions: 0, agreement: null, human_approvals: 0 };
    return CalibrationStatusSchema.parse({
      decisions: row.decisions,
      agreement: row.agreement === null ? null : Number(row.agreement),
      humanApprovals: row.human_approvals,
    });
  } catch (err) {
    throw mapDbError(err);
  }
}
