import type { APIRoute } from 'astro';
import { getRuntimeEnv } from '../lib/runtime-env';
import { collectCollectionSitemapUrls, renderUrlSet, resolveSiteOrigin } from '../lib/seo/sitemap';

export const GET: APIRoute = async ({ url }) => {
  const rawEnv = getRuntimeEnv();
  const siteOrigin = resolveSiteOrigin(rawEnv, url);
  const entries = await collectCollectionSitemapUrls(siteOrigin, rawEnv);
  return new Response(renderUrlSet(entries), {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  });
};
