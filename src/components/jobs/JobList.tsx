import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, Inbox, RefreshCw, Search } from 'lucide-react';
import {
  COUNTRY_OPTIONS,
  WORK_TYPE_LABELS,
  formatHoursLabel,
  formatLocationRule,
  formatRelativeAge,
  parseJobSearchParams,
  serializeJobSearchParams,
} from '../../lib/jobs/filters';
import type {
  CategoryPublic,
  JobFilters,
  JobListResponse,
  JobPublic,
  JobSort,
} from '../../schemas/jobs';
import { CheckedTick } from './CheckedTick';
import { CompanyMark } from './CompanyMark';
import { FilterPanel } from './FilterPanel';
import { JobCard } from './JobCard';
import { PayFigure } from './PayFigure';

export interface JobListProps {
  initialData: JobListResponse;
  initialFilters: JobFilters;
  categories: CategoryPublic[];
  stateOverride?: 'loading' | 'empty' | 'error' | 'long' | 'success';
  isPreviewSampleFallback?: boolean;
}

const LONG_STRESS_JOB: JobPublic = {
  id: '88888888-0000-4000-8000-000000000001',
  slug: 'long-title-stress-role',
  title:
    'Principal Distributed Systems and Remote Developer Experience Engineer with Deep Asynchronous Documentation Habits Globally',
  summary:
    'Lead distributed storage architecture, observability tooling, and asynchronous engineering standards across multiple regions with transparent compensation.',
  workType: 'full_time',
  seniority: 'lead',
  skills: [
    'TypeScript',
    'PostgreSQL',
    'Cloudflare Workers',
    'Astro',
    'React',
    'Distributed Systems',
    'Async Writing',
    'API Design',
    'Security',
    'Accessibility',
    'Performance',
    'Observability',
  ],
  hoursMin: 40,
  hoursMax: 40,
  locationPolicy: 'anywhere',
  allowedCountries: [],
  allowedRegions: [],
  tzMinOffset: null,
  tzMaxOffset: null,
  payMin: 185000,
  payMax: 240000,
  currency: 'USD',
  payPeriod: 'year',
  paySource: 'posting',
  applyUrl: 'https://boards.greenhouse.io/long-stress/jobs/1',
  sourceUrl: 'https://boards.greenhouse.io/long-stress/jobs/1',
  postedAt: '2026-12-10T10:00:00.000Z',
  validThrough: null,
  approvedAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
  riskBand: 'low',
  linkCheckedAt: '2026-12-11T10:00:00.000Z',
  companyId: '88888888-0000-4000-8000-000000000002',
  companySlug: 'long-stress-co',
  companyName: 'International Asynchronous Cloud Infrastructure Cooperative Holdings Ltd',
  companyDomain: 'intl-cloud.example',
  companyTier: 'A',
  categorySlug: 'software-engineering',
  categoryName: 'Software Engineering',
  sourceName: 'Greenhouse ATS',
  sourceKind: 'greenhouse_board',
  sourceAttribution: 'Found on Greenhouse ATS',
};

function buildPageHref(filters: JobFilters, pageNum: number): string {
  const params = serializeJobSearchParams({ ...filters, page: pageNum });
  const qs = params.toString();
  return qs ? `/jobs?${qs}` : '/jobs';
}

function buildAlertsHref(filters: JobFilters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.country) params.set('country', filters.country);
  const qs = params.toString();
  return qs ? `/alerts?${qs}` : '/alerts';
}

export const JobList: React.FC<JobListProps> = ({
  initialData,
  initialFilters,
  categories,
  stateOverride,
  isPreviewSampleFallback = false,
}) => {
  const [filters, setFilters] = useState<JobFilters>(initialFilters);
  const [keywordInput, setKeywordInput] = useState(initialFilters.q ?? '');
  const [data, setData] = useState<JobListResponse>(initialData);
  const [selectedJob, setSelectedJob] = useState<JobPublic | null>(initialData.items[0] ?? null);
  const [loadingSkeleton, setLoadingSkeleton] = useState(stateOverride === 'loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(
    stateOverride === 'error' ? 'Could not load roles right now.' : null,
  );

  const abortRef = useRef<AbortController | null>(null);
  const skeletonTimerRef = useRef<number | null>(null);
  const requestSeq = useRef(0);
  const filtersRef = useRef(filters);
  const keywordDirty = useRef(false);
  filtersRef.current = filters;

  const [showSelection, setShowSelection] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1200px)');
    const sync = () => setShowSelection(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => {
      mq.removeEventListener('change', sync);
      if (abortRef.current) abortRef.current.abort();
      if (skeletonTimerRef.current !== null) window.clearTimeout(skeletonTimerRef.current);
    };
  }, []);

  const fetchWithFilters = useCallback(
    async (nextFilters: JobFilters, history: 'push' | 'replace' | 'none' = 'push') => {
      setFilters(nextFilters);
      setErrorMessage(null);

      const qs = serializeJobSearchParams(nextFilters).toString();
      const browserUrl = qs ? `/jobs?${qs}` : '/jobs';
      if (history !== 'none') {
        const current = `${window.location.pathname}${window.location.search}`;
        if (current !== browserUrl) {
          const state = { rwsJobs: true };
          if (history === 'push') window.history.pushState(state, '', browserUrl);
          else window.history.replaceState(state, '', browserUrl);
        }
      }

      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = requestSeq.current + 1;
      requestSeq.current = seq;

      if (skeletonTimerRef.current !== null) window.clearTimeout(skeletonTimerRef.current);
      skeletonTimerRef.current = window.setTimeout(() => {
        if (requestSeq.current === seq) setLoadingSkeleton(true);
      }, 150);

      try {
        const res = await fetch(qs ? `/api/jobs?${qs}` : '/api/jobs', {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error('Request failed');
        }
        const json = (await res.json()) as JobListResponse & { ok?: boolean };
        if (!json.ok) {
          throw new Error('Invalid response');
        }
        if (requestSeq.current !== seq) return;
        setData({
          items: json.items,
          total: json.total,
          page: json.page,
          pageSize: json.pageSize,
          totalPages: json.totalPages,
        });
        setSelectedJob(json.items[0] ?? null);
        setLoadingSkeleton(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (requestSeq.current !== seq) return;
        setLoadingSkeleton(false);
        setErrorMessage('Could not load roles right now. Your filters are preserved.');
      } finally {
        if (requestSeq.current === seq && skeletonTimerRef.current !== null) {
          window.clearTimeout(skeletonTimerRef.current);
          skeletonTimerRef.current = null;
        }
      }
    },
    [],
  );

  useEffect(() => {
    const onPop = () => {
      const next = parseJobSearchParams(new URLSearchParams(window.location.search));
      keywordDirty.current = false;
      setKeywordInput(next.q ?? '');
      void fetchWithFilters(next, 'none');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [fetchWithFilters]);

  useEffect(() => {
    if (!keywordDirty.current) return;
    const handle = window.setTimeout(() => {
      const current = filtersRef.current;
      const q = keywordInput.trim() || undefined;
      if ((current.q ?? undefined) === q) return;
      void fetchWithFilters({ ...current, q, page: 1 }, 'replace');
    }, 300);
    return () => window.clearTimeout(handle);
  }, [keywordInput, fetchWithFilters]);

  const handlePatchFilters = (patch: Partial<JobFilters>) => {
    const next: JobFilters = { ...filters, ...patch };
    void fetchWithFilters(next);
  };

  const handleClearFilters = () => {
    setKeywordInput('');
    const cleared: JobFilters = {
      sort: 'newest',
      page: 1,
      pageSize: filters.pageSize,
    };
    void fetchWithFilters(cleared);
  };

  const handleSearchSubmit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    handlePatchFilters({
      q: keywordInput.trim() || undefined,
      page: 1,
    });
  };

  const displayItems =
    stateOverride === 'empty'
      ? []
      : stateOverride === 'long'
        ? [LONG_STRESS_JOB, ...data.items.slice(0, 3)]
        : data.items;

  const activeDetail =
    stateOverride === 'empty' || stateOverride === 'error' || displayItems.length === 0
      ? null
      : stateOverride === 'long'
        ? LONG_STRESS_JOB
        : (selectedJob ?? displayItems[0] ?? null);

  const isLoadingView = stateOverride === 'loading' || loadingSkeleton;
  const isErrorView = stateOverride === 'error' || errorMessage !== null;

  const startIdx = displayItems.length === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const endIdx = (data.page - 1) * data.pageSize + displayItems.length;
  const countText = isErrorView
    ? 'Roles could not be loaded'
    : stateOverride === 'empty'
      ? '0 vetted roles match these filters'
      : stateOverride === 'long'
        ? `Showing ${displayItems.length} roles (stress view)`
        : data.total === 0
          ? '0 vetted roles found'
          : `Showing ${startIdx}–${endIdx} of ${data.total} vetted roles`;

  return (
    <div className="shell jobs-shell" data-testid="jobs-explorer">
      <header className="jobs-top">
        <div className="jobs-top__head">
          <div>
            <p className="jobs-top__eyebrow">Hand-vetted shortlist</p>
            <h1 className="jobs-top__title">Search verified remote roles</h1>
            <p className="jobs-top__sub">
              No user accounts. No pay-to-rank. Every posting links back to the original source.
            </p>
          </div>
          {isPreviewSampleFallback && (
            <div className="jobs-preview-note">
              Preview sample dataset active (DATABASE_URL_PUBLIC not set locally)
            </div>
          )}
        </div>

        <form className="jobs-searchbar" role="search" onSubmit={handleSearchSubmit}>
          <div className="jobs-searchbar__field">
            <label className="jobs-searchbar__label" htmlFor="jobs-search-q">
              Keyword or skill
            </label>
            <input
              id="jobs-search-q"
              name="q"
              type="search"
              className="input"
              placeholder="e.g. TypeScript, PostgreSQL, support"
              value={keywordInput}
              onChange={(e) => {
                keywordDirty.current = true;
                setKeywordInput(e.target.value);
              }}
            />
          </div>

          <div className="jobs-searchbar__field">
            <label className="jobs-searchbar__label" htmlFor="jobs-search-country">
              I can work from
            </label>
            <select
              id="jobs-search-country"
              name="country"
              className="select"
              value={filters.country ?? ''}
              onChange={(e) =>
                handlePatchFilters({
                  country: e.target.value || undefined,
                  page: 1,
                })
              }
            >
              <option value="">Anywhere</option>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          <div className="jobs-searchbar__field">
            <label className="jobs-searchbar__label" htmlFor="jobs-search-cat">
              Category
            </label>
            <select
              id="jobs-search-cat"
              name="category"
              className="select"
              value={filters.category ?? ''}
              onChange={(e) =>
                handlePatchFilters({
                  category: e.target.value || undefined,
                  page: 1,
                })
              }
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <button type="submit" className="jobs-btn jobs-btn--primary jobs-searchbar__submit">
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            Search roles
          </button>
        </form>
      </header>

      <div className="jobs-workspace">
        <FilterPanel
          filters={filters}
          categories={categories}
          onChange={handlePatchFilters}
          onClear={handleClearFilters}
        />

        <section
          className="jobs-results-col"
          aria-labelledby="jobs-results-heading"
          aria-busy={isLoadingView ? 'true' : 'false'}
        >
          <h2 id="jobs-results-heading" className="sr-only">
            Search results
          </h2>
          <div className="jobs-toolbar">
            <p
              className="jobs-count tabular"
              role="status"
              aria-live="polite"
              data-testid="jobs-count"
            >
              {countText}
            </p>

            <div className="jobs-sort-wrap">
              <label className="field-label" htmlFor="jobs-sort-select">
                Sort
              </label>
              <select
                id="jobs-sort-select"
                className="select"
                value={filters.sort}
                onChange={(e) =>
                  handlePatchFilters({
                    sort: e.target.value as JobSort,
                    page: 1,
                  })
                }
              >
                <option value="newest">Newest checked</option>
                <option value="pay_desc">Highest pay</option>
                <option value="hours_asc">Fewest hours</option>
              </select>
            </div>
          </div>

          {isLoadingView ? (
            <div
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s3)' }}
              role="status"
              aria-label="Loading vetted roles"
              data-state="loading"
              data-testid="jobs-skeleton"
            >
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="jobs-skeleton-card">
                  <div className="jobs-sk-block" style={{ width: 44, height: 44 }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s2)' }}>
                    <div className="jobs-sk-block" style={{ width: '78%', height: 24 }} />
                    <div className="jobs-sk-block" style={{ width: '52%', height: 18 }} />
                    <div className="jobs-sk-block" style={{ width: '90%', height: 18 }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <div className="jobs-sk-block" style={{ width: '100%', height: 22 }} />
                  </div>
                </div>
              ))}
            </div>
          ) : isErrorView ? (
            <div
              className="jobs-state-panel jobs-state-panel--error"
              role="alert"
              data-state="error"
            >
              <AlertTriangle size={24} strokeWidth={1.75} aria-hidden="true" />
              <div>
                <h2 className="jobs-state-panel__title">Could not load roles right now</h2>
                <p className="jobs-state-panel__desc">
                  {errorMessage ??
                    'A temporary connection issue interrupted search. Your filters are preserved.'}
                </p>
                <div className="jobs-state-panel__actions">
                  <button
                    type="button"
                    className="jobs-btn jobs-btn--primary"
                    onClick={() => void fetchWithFilters(filters)}
                  >
                    <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
                    Try again
                  </button>
                  <a href="/report" className="jobs-btn jobs-btn--quiet">
                    Report a problem
                  </a>
                </div>
              </div>
            </div>
          ) : displayItems.length === 0 ? (
            <div className="jobs-state-panel" data-state="empty">
              <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
              <div>
                <h2 className="jobs-state-panel__title">No roles match these filters</h2>
                <p className="jobs-state-panel__desc">
                  Try clearing a country or work-type filter, or set up free weekly alerts for this
                  search.
                </p>
                <div className="jobs-state-panel__actions">
                  <button
                    type="button"
                    className="jobs-btn jobs-btn--primary"
                    onClick={handleClearFilters}
                  >
                    Clear filters
                  </button>
                  <a href={buildAlertsHref(filters)} className="jobs-btn jobs-btn--quiet">
                    Get alerts for this search
                  </a>
                </div>
              </div>
            </div>
          ) : (
            <div data-state={stateOverride === 'long' ? 'long' : 'success'}>
              <ul className="jobs-list">
                {displayItems.map((job) => (
                  <li key={job.id}>
                    <JobCard
                      job={job}
                      selected={showSelection && activeDetail?.id === job.id}
                      onSelectPreview={(picked) => setSelectedJob(picked)}
                    />
                  </li>
                ))}
              </ul>

              {data.totalPages > 1 && stateOverride !== 'long' && (
                <nav className="jobs-pagination" aria-label="Pagination">
                  <span className="jobs-pagination__info tabular">
                    Page {data.page} of {data.totalPages}
                  </span>
                  <div className="jobs-pagination__btns">
                    {data.page > 1 && (
                      <a
                        href={buildPageHref(filters, data.page - 1)}
                        className="jobs-btn jobs-btn--quiet"
                        onClick={(e) => {
                          e.preventDefault();
                          handlePatchFilters({ page: data.page - 1 });
                        }}
                      >
                        Previous
                      </a>
                    )}
                    {data.page < data.totalPages && (
                      <a
                        href={buildPageHref(filters, data.page + 1)}
                        className="jobs-btn jobs-btn--quiet"
                        onClick={(e) => {
                          e.preventDefault();
                          handlePatchFilters({ page: data.page + 1 });
                        }}
                      >
                        Next
                      </a>
                    )}
                  </div>
                </nav>
              )}
            </div>
          )}
        </section>

        {activeDetail && !isLoadingView && !isErrorView && (
          <aside className="job-detail-panel" aria-label="Selected role summary">
            <div className="job-detail-panel__head">
              <CompanyMark companyName={activeDetail.companyName} />
              <div style={{ minWidth: 0 }}>
                <h2 className="job-detail-panel__title">{activeDetail.title}</h2>
                <p className="field-hint" title={activeDetail.companyName}>
                  {activeDetail.companyName} · Tier {activeDetail.companyTier}
                </p>
              </div>
            </div>

            <div>
              <PayFigure job={activeDetail} size="xl" />
            </div>

            {activeDetail.summary && <p className="job-card__summary">{activeDetail.summary}</p>}

            <div className="job-detail-panel__facts">
              <div>
                <span className="job-detail-fact__label">Work type</span>
                <span className="job-detail-fact__value">
                  {WORK_TYPE_LABELS[activeDetail.workType]}
                </span>
              </div>
              <div>
                <span className="job-detail-fact__label">Eligibility</span>
                <span className="job-detail-fact__value">{formatLocationRule(activeDetail)}</span>
              </div>
              <div>
                <span className="job-detail-fact__label">Hours</span>
                <span className="job-detail-fact__value">
                  {formatHoursLabel(activeDetail) ?? 'See original posting'}
                </span>
              </div>
              <div>
                <span className="job-detail-fact__label">Checked</span>
                <span className="job-detail-fact__value">
                  {formatRelativeAge(activeDetail.linkCheckedAt ?? activeDetail.approvedAt)}
                </span>
              </div>
            </div>

            <div
              style={{ display: 'flex', alignItems: 'center', gap: 'var(--s2)', flexWrap: 'wrap' }}
            >
              <CheckedTick label="Human-vetted" />
              <span className="field-hint">
                {activeDetail.sourceAttribution ?? `Found on ${activeDetail.sourceName}`}
              </span>
            </div>

            <div className="job-detail-panel__actions">
              <a
                href={`/go/${activeDetail.id}`}
                className="jobs-btn jobs-btn--primary jobs-btn--full"
                target="_blank"
                rel="noopener noreferrer"
              >
                Apply on {activeDetail.sourceName}
                <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
              </a>
              <a
                href={`/jobs/${activeDetail.slug}`}
                className="jobs-btn jobs-btn--quiet jobs-btn--full"
              >
                Open full role page
              </a>
              <a
                href={`/report?job=${activeDetail.id}`}
                className="field-hint"
                style={{ alignSelf: 'flex-start', paddingTop: 'var(--s1)' }}
              >
                Report an issue with this listing
              </a>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
