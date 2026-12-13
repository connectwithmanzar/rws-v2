import type { RawEnvMap } from '../../env';
import { JobFiltersSchema } from '../../schemas/jobs';
import { loadPublicCategories, loadPublicCompanies, loadPublicJobs } from '../jobs/service';
import { loadPublishedReferralPrograms } from '../referrals/service';
import { getProgrammaticIntro } from './intros';
import { COUNTRY_SEO_LIST, WORK_TYPE_SEO_DEFS, isProgrammaticPageIndexable } from './programmatic';
import { normalizeSiteUrl } from './schema';

/** Public job filters reject pageSize above 50. A larger value 500s the jobs sitemap when a database is connected. */
export const SITEMAP_JOB_PAGE_SIZE = 50;

export interface SitemapUrlEntry {
  loc: string;
  lastmod?: string;
}

export interface SitemapIndexEntry {
  loc: string;
  lastmod?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const ts = Date.parse(value);
  if (Number.isNaN(ts)) return undefined;
  return new Date(ts).toISOString();
}

export function renderSitemapIndex(entries: ReadonlyArray<SitemapIndexEntry>): string {
  const rows = entries
    .map((entry) => {
      const lastmodTag = entry.lastmod
        ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`
        : '';
      return `  <sitemap>\n    <loc>${escapeXml(entry.loc)}</loc>${lastmodTag}\n  </sitemap>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</sitemapindex>\n`;
}

export function renderUrlSet(entries: ReadonlyArray<SitemapUrlEntry>): string {
  const rows = entries
    .map((entry) => {
      const lastmodTag = entry.lastmod
        ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`
        : '';
      return `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>${lastmodTag}\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`;
}

export function resolveSiteOrigin(rawEnv: RawEnvMap, requestUrl: URL): string {
  const configured =
    typeof rawEnv.PUBLIC_SITE_URL === 'string' && rawEnv.PUBLIC_SITE_URL.trim().length > 0
      ? rawEnv.PUBLIC_SITE_URL.trim()
      : requestUrl.origin;
  return normalizeSiteUrl(configured);
}

export function getCoreStaticUrls(siteOrigin: string): SitemapUrlEntry[] {
  const paths = [
    '/',
    '/jobs',
    '/referral-programs',
    '/match',
    '/alerts',
    '/how-we-vet',
    '/how-we-make-money',
    '/affiliate-disclosure',
  ];
  return paths.map((p) => ({
    loc: `${siteOrigin}${p}`,
  }));
}

export async function collectJobSitemapUrls(
  siteOrigin: string,
  rawEnv: RawEnvMap,
): Promise<SitemapUrlEntry[]> {
  const urls: SitemapUrlEntry[] = [];
  let page = 1;
  const maxPages = 20;

  while (page <= maxPages) {
    const filters = JobFiltersSchema.parse({
      sort: 'newest',
      page,
      pageSize: SITEMAP_JOB_PAGE_SIZE,
    });
    const { data } = await loadPublicJobs(filters, rawEnv);
    for (const job of data.items) {
      urls.push({
        loc: `${siteOrigin}/jobs/${job.slug}`,
        lastmod: toIsoDate(job.updatedAt ?? job.approvedAt ?? job.postedAt),
      });
    }
    if (page >= data.totalPages || data.items.length === 0) break;
    page += 1;
  }
  return urls;
}

export async function collectCompanySitemapUrls(
  siteOrigin: string,
  rawEnv: RawEnvMap,
): Promise<SitemapUrlEntry[]> {
  const { companies } = await loadPublicCompanies(500, rawEnv);
  return companies
    .filter((co) => co.liveRoles >= 1)
    .map((co) => ({
      loc: `${siteOrigin}/companies/${co.slug}`,
      lastmod: toIsoDate(co.updatedAt),
    }));
}

export async function collectCollectionSitemapUrls(
  siteOrigin: string,
  rawEnv: RawEnvMap,
): Promise<SitemapUrlEntry[]> {
  const urls: SitemapUrlEntry[] = [];

  for (const wt of WORK_TYPE_SEO_DEFS) {
    const intro = getProgrammaticIntro('work_type', wt.urlSlug);
    if (!intro.approved) continue;
    const { data } = await loadPublicJobs(
      { workType: wt.workType, sort: 'newest', page: 1, pageSize: 1 },
      rawEnv,
    );
    if (isProgrammaticPageIndexable({ liveCount: data.total, introApproved: intro.approved })) {
      urls.push({ loc: `${siteOrigin}/remote-${wt.urlSlug}-jobs` });
    }
  }

  const categories = await loadPublicCategories(rawEnv);
  for (const cat of categories) {
    const intro = getProgrammaticIntro('category', cat.slug);
    if (isProgrammaticPageIndexable({ liveCount: cat.liveRoles, introApproved: intro.approved })) {
      urls.push({ loc: `${siteOrigin}/remote-jobs/${cat.slug}` });
    }
  }

  const countryIntroDefault = getProgrammaticIntro('country', 'default');
  if (countryIntroDefault.approved) {
    for (const c of COUNTRY_SEO_LIST) {
      const intro = getProgrammaticIntro('country', c.slug);
      const { data } = await loadPublicJobs(
        { country: c.code, sort: 'newest', page: 1, pageSize: 1 },
        rawEnv,
      );
      if (isProgrammaticPageIndexable({ liveCount: data.total, introApproved: intro.approved })) {
        urls.push({ loc: `${siteOrigin}/remote-jobs-for/${c.slug}` });
      }
    }
  }

  const referrals = await loadPublishedReferralPrograms(rawEnv);
  for (const program of referrals.programs) {
    urls.push({
      loc: `${siteOrigin}/referral-programs/${program.slug}`,
      lastmod: toIsoDate(program.termsCheckedAt ?? program.updatedAt),
    });
  }

  return urls;
}
