import { ZodError } from 'zod';
import { isAppError } from './errors';

export function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function handleApiError(err: unknown): Response {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const msg = first?.message || 'Invalid request data.';
    return jsonResponse({ ok: false, code: 'INVALID_INPUT', error: msg }, 400);
  }
  if (isAppError(err)) {
    return jsonResponse({ ok: false, code: err.code, error: err.message }, err.statusCode);
  }
  return jsonResponse(
    {
      ok: false,
      code: 'INTERNAL_ERROR',
      error: 'Something went wrong while saving. Please try again.',
    },
    500,
  );
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ZodError([
      {
        code: 'custom',
        path: [],
        message: 'Malformed JSON request body.',
      },
    ]);
  }
}
