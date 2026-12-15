import type { APIRoute } from 'astro';
import { handleApiError, jsonResponse } from '../../lib/http';
import { loadMatchIndexRoles } from '../../lib/jobs/service';
import { getRuntimeEnv } from '../../lib/runtime-env';
import { MatchIndexResponseSchema } from '../../schemas/match';

export const GET: APIRoute = async ({ url }) => {
  const rawEnv = getRuntimeEnv();
  const isPreview = rawEnv.WORKER_ENV === 'preview';
  const stateParam = isPreview ? url.searchParams.get('state') : null;

  if (stateParam === 'error') {
    return jsonResponse(
      {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Could not load the live role index right now. Please try again.',
      },
      500,
    );
  }

  if (stateParam === 'empty') {
    const emptyPayload = MatchIndexResponseSchema.parse({
      ok: true,
      items: [],
      total: 0,
      generatedAt: new Date().toISOString(),
      isPreviewSampleFallback: true,
    });
    return jsonResponse(emptyPayload, 200, {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    });
  }

  try {
    const { items, isPreviewSampleFallback } = await loadMatchIndexRoles(rawEnv);
    const payload = MatchIndexResponseSchema.parse({
      ok: true,
      items,
      total: items.length,
      generatedAt: new Date().toISOString(),
      isPreviewSampleFallback,
    });

    return jsonResponse(payload, 200, {
      'Cache-Control': 'public, max-age=120, stale-while-revalidate=600',
      'CDN-Cache-Control': 'public, max-age=120, stale-while-revalidate=600',
      'X-Robots-Tag': 'noindex, nofollow',
    });
  } catch (err) {
    return handleApiError(err);
  }
};
