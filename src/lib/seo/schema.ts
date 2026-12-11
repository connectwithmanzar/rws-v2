export interface BreadcrumbItem {
  name: string;
  url: string;
}

export interface ItemListEntry {
  name: string;
  url: string;
  position: number;
}

export function normalizeSiteUrl(siteUrl: string): string {
  return siteUrl.replace(/\/+$/, '');
}

export function buildOrganizationSchema(siteUrl: string): Record<string, unknown> {
  const base = normalizeSiteUrl(siteUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Remote Work Syndicate',
    url: `${base}/`,
    logo: `${base}/og-default.png`,
    description:
      'A free, global shortlist of hand-vetted remote roles and verified referral programs. No user accounts and no pay-to-rank.',
  };
}

export function buildWebSiteSchema(siteUrl: string): Record<string, unknown> {
  const base = normalizeSiteUrl(siteUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Remote Work Syndicate',
    url: `${base}/`,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${base}/jobs?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildBreadcrumbSchema(
  siteUrl: string,
  items: ReadonlyArray<BreadcrumbItem>,
): Record<string, unknown> {
  const base = normalizeSiteUrl(siteUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : `${base}${item.url}`,
    })),
  };
}

export function buildItemListSchema(params: {
  siteUrl: string;
  name: string;
  url: string;
  items: ReadonlyArray<ItemListEntry>;
}): Record<string, unknown> {
  const base = normalizeSiteUrl(params.siteUrl);
  const fullUrl = params.url.startsWith('http') ? params.url : `${base}${params.url}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: params.name,
    url: fullUrl,
    numberOfItems: params.items.length,
    itemListElement: params.items.map((item) => ({
      '@type': 'ListItem',
      position: item.position,
      name: item.name,
      url: item.url.startsWith('http') ? item.url : `${base}${item.url}`,
    })),
  };
}

/**
 * Safely encodes JSON-LD so `<`, `>`, `&`, and line separators never break out of `<script>`.
 */
export function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
