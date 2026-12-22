import type { APIRoute } from 'astro';
import { performManualAdd } from '../../../lib/admin/service';
import { handleApiError, jsonResponse, parseJsonBody } from '../../../lib/http';
import { getRuntimeEnv } from '../../../lib/runtime-env';
import { ManualAddInputSchema } from '../../../schemas/admin';

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.adminAuth) {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }
  try {
    const rawBody = await parseJsonBody(request);
    const input = ManualAddInputSchema.parse(rawBody);
    const requestId = request.headers.get('cf-ray') ?? crypto.randomUUID();
    const result = await performManualAdd(
      getRuntimeEnv(),
      locals.adminAuth.actor,
      input,
      requestId,
    );
    return jsonResponse({ ok: true, id: result.id, slug: result.slug, rules: result.rules }, 201);
  } catch (err) {
    return handleApiError(err);
  }
};
