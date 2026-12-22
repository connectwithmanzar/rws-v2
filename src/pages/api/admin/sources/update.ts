import type { APIRoute } from 'astro';
import { performUpdateSource } from '../../../../lib/admin/service';
import { handleApiError, jsonResponse, parseJsonBody } from '../../../../lib/http';
import { getRuntimeEnv } from '../../../../lib/runtime-env';
import { UpdateSourceInputSchema } from '../../../../schemas/admin';

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.adminAuth) {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }
  try {
    const rawBody = await parseJsonBody(request);
    const input = UpdateSourceInputSchema.parse(rawBody);
    const requestId = request.headers.get('cf-ray') ?? crypto.randomUUID();
    await performUpdateSource(getRuntimeEnv(), locals.adminAuth.actor, input, requestId);
    return jsonResponse({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
};
