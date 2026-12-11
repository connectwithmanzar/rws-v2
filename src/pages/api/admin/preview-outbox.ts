import type { APIRoute } from 'astro';
import { loadPreviewOutboxEmailsForAdmin } from '../../../lib/alerts/service';
import { jsonResponse } from '../../../lib/http';
import { shouldUsePreviewPublicFallback } from '../../../lib/jobs/service';
import { getRuntimeEnv } from '../../../lib/runtime-env';

/**
 * Preview-only endpoint for admin verification of dry-run alert emails when
 * WORKER_ENV=preview and DATABASE_URL_PUBLIC is absent. Never active in staging/prod.
 */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.adminAuth) {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }
  const rawEnv = getRuntimeEnv();
  if (!shouldUsePreviewPublicFallback(rawEnv)) {
    return jsonResponse({ ok: false, error: 'Not found' }, 404);
  }
  return jsonResponse({
    ok: true,
    emails: loadPreviewOutboxEmailsForAdmin(rawEnv),
  });
};
