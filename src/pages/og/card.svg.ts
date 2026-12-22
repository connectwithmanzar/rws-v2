import type { APIRoute } from 'astro';
import { buildMeridianOgSvg } from '../../lib/seo/og';

export const GET: APIRoute = async ({ url }) => {
  const title = url.searchParams.get('title')?.trim().slice(0, 90) || 'Remote Work Syndicate';
  const eyebrow = url.searchParams.get('eyebrow')?.trim().slice(0, 48) || undefined;
  const subtitle = url.searchParams.get('subtitle')?.trim().slice(0, 120) || undefined;

  const svg = buildMeridianOgSvg({ title, eyebrow, subtitle });

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
};
