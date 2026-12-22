import type { WorkerSqlExecutor } from '../ingest/normalise';
import type { AdapterDeps } from '../ingest/types';

export const KNOWN_ATS_DOMAINS = new Set<string>([
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'greenhouse.io',
  'jobs.lever.co',
  'lever.co',
  'jobs.ashbyhq.com',
  'ashbyhq.com',
  'jobs.workable.com',
  'apply.workable.com',
  'workable.com',
  'jobs.smartrecruiters.com',
  'smartrecruiters.com',
  'breezy.hr',
  'recruitee.com',
  'rippling.com',
  'myworkdayjobs.com',
  'bamboohr.com',
  'wellfound.com',
  'remotive.com',
  'remoteok.com',
]);

export const FREE_MAIL_DOMAINS = new Set<string>([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'icloud.com',
  'mail.com',
  'yandex.com',
  'gmx.com',
  'zoho.com',
]);

export const SHORTENER_HOSTS = new Set<string>([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rb.gy',
  'shorturl.at',
  'cutt.ly',
  'tiny.cc',
  'lnkd.in',
]);

export const MESSAGING_HOSTS = new Set<string>([
  't.me',
  'telegram.me',
  'telegram.org',
  'wa.me',
  'chat.whatsapp.com',
  'api.whatsapp.com',
  'whatsapp.com',
  'discord.gg',
]);

export function normalizeHost(urlOrHost: string | null | undefined): string | null {
  if (!urlOrHost) return null;
  const trimmed = urlOrHost.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    if (trimmed.includes('://')) {
      return new URL(trimmed).hostname.toLowerCase().replace(/^www\./, '');
    }
    return trimmed.replace(/^www\./, '').split('/')[0] ?? null;
  } catch {
    return null;
  }
}

export function hostMatchesSet(host: string | null, candidates: Set<string>): boolean {
  if (!host) return false;
  if (candidates.has(host)) return true;
  for (const candidate of candidates) {
    if (host.endsWith(`.${candidate}`)) return true;
  }
  return false;
}

export function isKnownAtsHost(host: string | null): boolean {
  return hostMatchesSet(host, KNOWN_ATS_DOMAINS);
}

export function isDomainOrSubdomain(host: string | null, companyDomain: string | null): boolean {
  if (!host || !companyDomain) return false;
  const normComp = normalizeHost(companyDomain);
  if (!normComp) return false;
  return host === normComp || host.endsWith(`.${normComp}`);
}

export interface DnsCheckResult {
  resolves: boolean;
  answers: string[];
  error?: string;
}

export interface RdapCheckResult {
  domainCreatedAt: Date | null;
  domainAgeDays: number | null;
  error?: string;
}

export interface CompanyEvidenceItem {
  kind: 'dns' | 'rdap' | 'ats' | 'manual';
  url: string;
  checked_at: string;
  note: string;
}

export async function checkDnsViaDoh(
  domain: string,
  deps: AdapterDeps = {},
): Promise<DnsCheckResult> {
  const fetchFn = deps.fetchImpl ?? fetch;
  const cleanDomain = normalizeHost(domain);
  if (!cleanDomain) {
    return { resolves: false, answers: [], error: 'invalid_domain' };
  }

  const endpoint = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(cleanDomain)}&type=A`;
  try {
    const res = await fetchFn(endpoint, {
      headers: { Accept: 'application/dns-json' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return { resolves: false, answers: [], error: `doh_http_${res.status}` };
    }
    const body = (await res.json()) as {
      Status?: number;
      Answer?: Array<{ data?: string }>;
    };
    const answers = (body.Answer ?? [])
      .map((a) => a.data)
      .filter((v): v is string => typeof v === 'string' && v.length > 0);
    return {
      resolves: body.Status === 0 && answers.length > 0,
      answers,
    };
  } catch (err) {
    return {
      resolves: false,
      answers: [],
      error: err instanceof Error ? err.message : 'doh_failed',
    };
  }
}

export async function checkRdapDomainAge(
  domain: string,
  deps: AdapterDeps = {},
  now: Date = new Date(),
): Promise<RdapCheckResult> {
  const fetchFn = deps.fetchImpl ?? fetch;
  const cleanDomain = normalizeHost(domain);
  if (!cleanDomain) {
    return { domainCreatedAt: null, domainAgeDays: null, error: 'invalid_domain' };
  }

  const endpoint = `https://rdap.org/domain/${encodeURIComponent(cleanDomain)}`;
  try {
    const res = await fetchFn(endpoint, {
      headers: { Accept: 'application/rdap+json, application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { domainCreatedAt: null, domainAgeDays: null, error: `rdap_http_${res.status}` };
    }
    const body = (await res.json()) as {
      events?: Array<{ eventAction?: string; eventDate?: string }>;
    };
    const regEvent = (body.events ?? []).find(
      (ev) => ev.eventAction === 'registration' && typeof ev.eventDate === 'string',
    );
    if (!regEvent?.eventDate) {
      return { domainCreatedAt: null, domainAgeDays: null, error: 'rdap_missing_registration' };
    }
    const createdMs = Date.parse(regEvent.eventDate);
    if (Number.isNaN(createdMs)) {
      return { domainCreatedAt: null, domainAgeDays: null, error: 'rdap_invalid_date' };
    }
    const createdDate = new Date(createdMs);
    const ageDays = Math.floor((now.getTime() - createdMs) / 86_400_000);
    return { domainCreatedAt: createdDate, domainAgeDays: ageDays };
  } catch (err) {
    return {
      domainCreatedAt: null,
      domainAgeDays: null,
      error: err instanceof Error ? err.message : 'rdap_failed',
    };
  }
}

export function deriveCompanyTier(opts: {
  isAtsHosted: boolean;
  domainResolvable: boolean;
  domainAgeDays: number | null;
  corroborationCount: number;
}): 'A' | 'B' | 'C' | 'unverified' {
  if (!opts.domainResolvable && !opts.isAtsHosted) {
    return 'unverified';
  }
  if (opts.isAtsHosted && opts.domainResolvable) {
    return 'A';
  }
  if (
    opts.domainResolvable &&
    (opts.domainAgeDays === null || opts.domainAgeDays >= 180) &&
    opts.corroborationCount >= 2
  ) {
    return 'A';
  }
  if (opts.domainResolvable && (opts.domainAgeDays === null || opts.domainAgeDays >= 180)) {
    return 'B';
  }
  if (opts.domainResolvable) {
    return 'C';
  }
  return 'unverified';
}

export async function enrichAndCacheCompanyDomain(
  db: WorkerSqlExecutor,
  companyId: string,
  options: {
    isAtsHosted: boolean;
    deps?: AdapterDeps;
    now?: Date;
  },
): Promise<{
  domain: string | null;
  domainResolvable: boolean;
  domainAgeDays: number | null;
  corroborationCount: number;
  tier: 'A' | 'B' | 'C' | 'unverified';
  evidence: CompanyEvidenceItem[];
}> {
  const now = options.now ?? new Date();
  const rowRes = await db.query<{
    domain: string | null;
    domain_created_at: string | Date | null;
    verification_tier: 'A' | 'B' | 'C' | 'unverified';
    evidence: unknown;
  }>(
    `SELECT domain, domain_created_at, verification_tier, evidence
     FROM public.companies
     WHERE id = $1
     LIMIT 1`,
    [companyId],
  );
  const comp = rowRes.rows[0];
  if (!comp) {
    return {
      domain: null,
      domainResolvable: false,
      domainAgeDays: null,
      corroborationCount: 0,
      tier: 'unverified',
      evidence: [],
    };
  }

  const existingEvidence: CompanyEvidenceItem[] = Array.isArray(comp.evidence)
    ? (comp.evidence as CompanyEvidenceItem[])
    : [];

  if (!comp.domain) {
    const tier = deriveCompanyTier({
      isAtsHosted: options.isAtsHosted,
      domainResolvable: false,
      domainAgeDays: null,
      corroborationCount: existingEvidence.length,
    });
    return {
      domain: null,
      domainResolvable: false,
      domainAgeDays: null,
      corroborationCount: existingEvidence.length,
      tier,
      evidence: existingEvidence,
    };
  }

  const checkedAt = now.toISOString();
  const dns = await checkDnsViaDoh(comp.domain, options.deps);
  const nextEvidence = [...existingEvidence];

  if (dns.resolves && !nextEvidence.some((e) => e.kind === 'dns')) {
    nextEvidence.push({
      kind: 'dns',
      url: `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(comp.domain)}&type=A`,
      checked_at: checkedAt,
      note: `DNS A resolved (${dns.answers.slice(0, 2).join(', ')})`,
    });
  }

  let createdAt: Date | null = comp.domain_created_at ? new Date(comp.domain_created_at) : null;
  let ageDays: number | null =
    createdAt && !Number.isNaN(createdAt.getTime())
      ? Math.floor((now.getTime() - createdAt.getTime()) / 86_400_000)
      : null;

  if (!createdAt && dns.resolves) {
    const rdap = await checkRdapDomainAge(comp.domain, options.deps, now);
    if (rdap.domainCreatedAt) {
      createdAt = rdap.domainCreatedAt;
      ageDays = rdap.domainAgeDays;
      if (!nextEvidence.some((e) => e.kind === 'rdap')) {
        nextEvidence.push({
          kind: 'rdap',
          url: `https://rdap.org/domain/${encodeURIComponent(comp.domain)}`,
          checked_at: checkedAt,
          note: `Domain registered ${createdAt.toISOString().slice(0, 10)}`,
        });
      }
    }
  }

  const tier = deriveCompanyTier({
    isAtsHosted: options.isAtsHosted,
    domainResolvable: dns.resolves,
    domainAgeDays: ageDays,
    corroborationCount: nextEvidence.length,
  });

  await db.query(
    `UPDATE public.companies
     SET domain_created_at = COALESCE(domain_created_at, $2::date),
         verification_tier = $3,
         evidence = $4::jsonb
     WHERE id = $1`,
    [
      companyId,
      createdAt ? createdAt.toISOString().slice(0, 10) : null,
      tier,
      JSON.stringify(nextEvidence),
    ],
  );

  return {
    domain: comp.domain,
    domainResolvable: dns.resolves,
    domainAgeDays: ageDays,
    corroborationCount: nextEvidence.length,
    tier,
    evidence: nextEvidence,
  };
}
