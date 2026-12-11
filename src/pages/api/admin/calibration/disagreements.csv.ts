import type { APIRoute } from 'astro';
import { formatDisagreementsCsv } from '../../../../lib/admin/calibration-csv';
import { loadCalibrationReport } from '../../../../lib/admin/service';
import { handleApiError } from '../../../../lib/http';
import { getRuntimeEnv } from '../../../../lib/runtime-env';

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.adminAuth) {
    return new Response('Forbidden', { status: 403 });
  }
  try {
    const report = await loadCalibrationReport(getRuntimeEnv());
    const csv = formatDisagreementsCsv(report.disagreements);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="rws-calibration-disagreements.csv"',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
};
