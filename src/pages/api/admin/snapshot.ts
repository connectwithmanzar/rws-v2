import type { APIRoute } from 'astro';
import { loadAdminSnapshot } from '../../../lib/admin/service';
import { handleApiError, jsonResponse } from '../../../lib/http';
import { getRuntimeEnv } from '../../../lib/runtime-env';

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.adminAuth) {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }
  try {
    const snapshot = await loadAdminSnapshot(getRuntimeEnv());
    return jsonResponse({ ok: true, snapshot });
  } catch (err) {
    return handleApiError(err);
  }
};
