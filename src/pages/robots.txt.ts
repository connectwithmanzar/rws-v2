import type { APIRoute } from 'astro';
import { getRuntimeEnv } from '../lib/runtime-env';
import { resolveSiteOrigin } from '../lib/seo/sitemap';

export const GET: APIRoute = async ({ url }) => {
  const siteOrigin = resolveSiteOrigin(getRuntimeEnv(), url);
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /go/',
    'Disallow: /api/',
    'Disallow: /styleguide',
    '',
    `Sitemap: ${siteOrigin}/sitemap.xml`,
    '',
  ].join('\n');

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
