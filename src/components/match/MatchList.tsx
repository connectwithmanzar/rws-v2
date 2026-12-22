import React from 'react';
import { AlertTriangle, Bell, Edit3, Inbox, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { MATCH_BAND_LABELS, toJobPublicFromMatchIndex } from '../../lib/match/score';
import type { JobPublic } from '../../schemas/jobs';
import type { MatchProfile, MatchResult } from '../../schemas/match';
import { JobCard } from '../jobs/JobCard';

export interface MatchListProps {
  profile: MatchProfile;
  results: MatchResult[];
  loading: boolean;
  errorMessage: string | null;
  stateOverride?: 'loading' | 'empty' | 'error' | 'long' | 'success';
  hasSavedDeviceProfile: boolean;
  onEditProfile: () => void;
  onStartOver: () => void;
  onRetry: () => void;
  onForgetDeviceProfile: () => void;
}

const LONG_STRESS_MATCH_JOB: JobPublic = {
  id: '99999999-0000-4000-8000-000000000001',
  slug: 'long-match-stress-role',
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
  companyId: '99999999-0000-4000-8000-000000000002',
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

function buildAlertsPrefillHref(profile: MatchProfile): string {
  const params = new URLSearchParams();
  if (profile.categories[0]) params.set('category', profile.categories[0]);
  if (profile.country) params.set('country', profile.country);
  if (profile.workTypes[0]) params.set('type', profile.workTypes[0]);
  const qs = params.toString();
  return qs ? `/alerts?${qs}` : '/alerts';
}

export const MatchList: React.FC<MatchListProps> = ({
  profile,
  results,
  loading,
  errorMessage,
  stateOverride,
  hasSavedDeviceProfile,
  onEditProfile,
  onStartOver,
  onRetry,
  onForgetDeviceProfile,
}) => {
  const isLoading = stateOverride === 'loading' || loading;
  const isError = stateOverride === 'error' || errorMessage !== null;
  const isLong = stateOverride === 'long';
  const isEmpty =
    stateOverride === 'empty' || (!isLoading && !isError && !isLong && results.length === 0);

  const strongCount = results.filter((r) => r.band === 'strong').length;
  const goodCount = results.filter((r) => r.band === 'good').length;
  const stretchCount = results.filter((r) => r.band === 'stretch').length;

  return (
    <section className="match-results-wrap" aria-label="Matched remote roles">
      <div className="match-results-toolbar">
        <div>
          <p
            className="jobs-count tabular"
            role="status"
            aria-live="polite"
            data-testid="match-count"
          >
            {isLoading
              ? 'Scoring live vetted roles on this device...'
              : isError
                ? 'Could not load live roles right now'
                : isLong
                  ? 'Showing 1 long-text stress match'
                  : isEmpty
                    ? '0 matching live roles'
                    : `${results.length} live roles ranked (${strongCount} strong, ${goodCount} good, ${stretchCount} stretch)`}
          </p>
        </div>

        <div className="match-results-toolbar__actions">
          <button type="button" className="jobs-btn jobs-btn--quiet" onClick={onEditProfile}>
            <Edit3 size={15} strokeWidth={1.75} aria-hidden="true" />
            Edit profile
          </button>
          <button type="button" className="jobs-btn jobs-btn--quiet" onClick={onStartOver}>
            <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
            Start over
          </button>
          {hasSavedDeviceProfile && (
            <button
              type="button"
              className="jobs-btn jobs-btn--quiet"
              onClick={onForgetDeviceProfile}
            >
              <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
              Forget saved profile
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s3)' }}
          role="status"
          aria-busy="true"
          aria-label="Matching roles locally"
          data-state="loading"
        >
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="jobs-skeleton-card">
              <div className="jobs-sk-block" style={{ width: 44, height: 44 }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s2)' }}>
                <div className="jobs-sk-block" style={{ width: '74%', height: 24 }} />
                <div className="jobs-sk-block" style={{ width: '48%', height: 18 }} />
                <div className="jobs-sk-block" style={{ width: '88%', height: 18 }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <div className="jobs-sk-block" style={{ width: '100%', height: 22 }} />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="jobs-state-panel jobs-state-panel--error" role="alert" data-state="error">
          <AlertTriangle size={24} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <h2 className="jobs-state-panel__title">Could not load the live role index</h2>
            <p className="jobs-state-panel__desc">
              {errorMessage ??
                'A temporary connection issue interrupted fetching the public index.'}
            </p>
            <div className="jobs-state-panel__actions">
              <button type="button" className="jobs-btn jobs-btn--primary" onClick={onRetry}>
                <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
                Try again
              </button>
              <button type="button" className="jobs-btn jobs-btn--quiet" onClick={onEditProfile}>
                Back to profile
              </button>
            </div>
          </div>
        </div>
      ) : isEmpty ? (
        <div className="jobs-state-panel" data-state="empty">
          <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <h2 className="jobs-state-panel__title">No live roles fit yet</h2>
            <p className="jobs-state-panel__desc">
              Try broadening your country, work type, or minimum pay — or subscribe to weekly alerts
              pre-filled with your interests (nothing is sent unless you submit the form).
            </p>
            <div className="jobs-state-panel__actions">
              <a
                href={buildAlertsPrefillHref(profile)}
                className="jobs-btn jobs-btn--primary"
                data-testid="match-empty-alerts-link"
              >
                <Bell size={16} strokeWidth={1.75} aria-hidden="true" />
                Get alerts with these interests
              </a>
              <button type="button" className="jobs-btn jobs-btn--quiet" onClick={onEditProfile}>
                Adjust profile
              </button>
            </div>
          </div>
        </div>
      ) : isLong ? (
        <div data-state="long">
          <ul className="jobs-list">
            <li>
              <JobCard
                job={LONG_STRESS_MATCH_JOB}
                matchBadge="Strong match"
                matchReason="Matches TypeScript, PostgreSQL, Cloudflare Workers +9 · Open globally · Pay meets minimum target"
              />
            </li>
          </ul>
        </div>
      ) : (
        <div data-state="success">
          <ul className="jobs-list" data-testid="match-results-list">
            {results.map((res) => (
              <li key={res.job.id}>
                <JobCard
                  job={toJobPublicFromMatchIndex(res.job)}
                  matchBadge={MATCH_BAND_LABELS[res.band]}
                  matchReason={res.reason}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
