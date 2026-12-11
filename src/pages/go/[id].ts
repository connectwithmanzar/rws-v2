import type { APIRoute } from 'astro';
import { z } from 'zod';
import { publicDb } from '../../db/clients';
import { callRateLimitHit } from '../../db/public';
import { trackApplyClickAndGetTarget } from '../../lib/jobs/service';
import { getRuntimeEnv } from '../../lib/runtime-env';
import { getClientIp, hmacSha256Hex } from '../../lib/security';
import { ClickChannelSchema } from '../../schemas/public-actions';

const UuidSchema = z.uuid();

function extractCountryCode(request: Request): string | null {
  const candidate = request.headers.get('cf-ipcountry') ?? '';
  const upper = candidate.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'XX' || upper === 'T1') {
    return null;
  }
  return upper;
}

export const GET: APIRoute = async ({ params, url, request }) => {
  const idParse = UuidSchema.safeParse(params.id);
  if (!idParse.success) {
    return new Response('Role not found.', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  const rawEnv = getRuntimeEnv();
  const channelParse = ClickChannelSchema.safeParse(
    url.searchParams.get('ch')?.trim().toLowerCase(),
  );
  const channel = channelParse.success ? channelParse.data : 'web';
  const country = extractCountryCode(request);

  // Enforce public click rate limit when HASH_SECRET + DATABASE_URL_PUBLIC are configured
  const hasPublicDb =
    typeof rawEnv.DATABASE_URL_PUBLIC === 'string' && rawEnv.DATABASE_URL_PUBLIC.trim().length > 0;
  const hashSecret =
    typeof rawEnv.HASH_SECRET === 'string' && rawEnv.HASH_SECRET.trim().length >= 16
      ? rawEnv.HASH_SECRET.trim()
      : null;

  if (hasPublicDb && hashSecret) {
    try {
      const ip = getClientIp(request);
      const keyHash = await hmacSha256Hex(hashSecret, `${ip}|click`);
      const allowed = await callRateLimitHit(publicDb(rawEnv), {
        bucket: 'click',
        keyHash,
        windowSeconds: 60,
        maxHits: 120,
      });
      if (!allowed) {
        return new Response('Too many clicks in a short window. Please wait a minute.', {
          status: 429,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            'Retry-After': '60',
            'X-Robots-Tag': 'noindex, nofollow',
          },
        });
      }
    } catch {
      // Never block an apply click if rate-limiter is transiently unavailable
    }
  }

  let targetUrl: string | null;
  try {
    targetUrl = await trackApplyClickAndGetTarget(
      {
        jobId: idParse.data,
        channel,
        country,
      },
      rawEnv,
    );
  } catch {
    return new Response('Could not verify application link right now.', {
      status: 500,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  if (!targetUrl || !targetUrl.startsWith('https://')) {
    return new Response('Role not found or no longer active.', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: targetUrl,
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
};
