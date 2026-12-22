import type { APIRoute } from 'astro';
import { getRuntimeEnv } from '../lib/runtime-env';
import { getCoreStaticUrls, renderUrlSet, resolveSiteOrigin } from '../lib/seo/sitemap';

export const GET: APIRoute = async ({ url }) => {
  const siteOrigin = resolveSiteOrigin(getRuntimeEnv(), url);
  const xml = renderUrlSet(getCoreStaticUrls(siteOrigin));
  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  });
};
