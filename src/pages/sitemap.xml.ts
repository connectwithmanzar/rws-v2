import type { APIRoute } from 'astro';
import { getRuntimeEnv } from '../lib/runtime-env';
import {
  collectCollectionSitemapUrls,
  collectCompanySitemapUrls,
  collectJobSitemapUrls,
  renderSitemapIndex,
  resolveSiteOrigin,
  type SitemapIndexEntry,
} from '../lib/seo/sitemap';

export const GET: APIRoute = async ({ url }) => {
  const rawEnv = getRuntimeEnv();
  const siteOrigin = resolveSiteOrigin(rawEnv, url);

  const [jobs, companies, collections] = await Promise.all([
    collectJobSitemapUrls(siteOrigin, rawEnv),
    collectCompanySitemapUrls(siteOrigin, rawEnv),
    collectCollectionSitemapUrls(siteOrigin, rawEnv),
  ]);

  const entries: SitemapIndexEntry[] = [{ loc: `${siteOrigin}/sitemap-pages.xml` }];

  if (jobs.length > 0) {
    entries.push({
      loc: `${siteOrigin}/sitemap-jobs.xml`,
      lastmod: jobs[0]?.lastmod,
    });
  }
  if (companies.length > 0) {
    entries.push({
      loc: `${siteOrigin}/sitemap-companies.xml`,
      lastmod: companies[0]?.lastmod,
    });
  }
  if (collections.length > 0) {
    entries.push({
      loc: `${siteOrigin}/sitemap-collections.xml`,
    });
  }

  return new Response(renderSitemapIndex(entries), {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  });
};
