import type { APIRoute } from 'astro';
import { parseJobSearchParams } from '../../lib/jobs/filters';
import { loadPublicJobs } from '../../lib/jobs/service';
import { getRuntimeEnv } from '../../lib/runtime-env';
import { handleApiError, jsonResponse } from '../../lib/http';

export const GET: APIRoute = async ({ url }) => {
  const rawEnv = getRuntimeEnv();

  if (rawEnv.WORKER_ENV === 'preview' && url.searchParams.get('state') === 'error') {
    return jsonResponse(
      {
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Could not load roles right now. Please try again.',
      },
      500,
    );
  }

  try {
    const filters = parseJobSearchParams(url.searchParams);
    const { data, isPreviewSampleFallback } = await loadPublicJobs(filters, rawEnv);

    return jsonResponse(
      {
        ok: true,
        ...data,
        filters,
        isPreviewSampleFallback,
      },
      200,
      {
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
        'CDN-Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    );
  } catch (err) {
    return handleApiError(err);
  }
};
