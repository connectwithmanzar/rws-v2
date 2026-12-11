import type { APIRoute } from 'astro';
import { z } from 'zod';
import { performJobAction } from '../../../../../lib/admin/service';
import { handleApiError, jsonResponse, parseJsonBody } from '../../../../../lib/http';
import { getRuntimeEnv } from '../../../../../lib/runtime-env';
import { AdminJobActionSchema } from '../../../../../schemas/admin';

const JobIdSchema = z.uuid();

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.adminAuth) {
    return jsonResponse({ ok: false, error: 'Forbidden' }, 403);
  }
  try {
    const jobId = JobIdSchema.parse(params.id);
    const rawBody = await parseJsonBody(request);
    const input = AdminJobActionSchema.parse(rawBody);
    const requestId = request.headers.get('cf-ray') ?? crypto.randomUUID();
    const result = await performJobAction(
      getRuntimeEnv(),
      jobId,
      locals.adminAuth.actor,
      input,
      requestId,
    );
    return jsonResponse({ ok: true, result });
  } catch (err) {
    return handleApiError(err);
  }
};
