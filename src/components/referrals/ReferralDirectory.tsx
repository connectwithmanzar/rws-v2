import { AlertCircle, BellRing, Clock, Filter, RotateCcw } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import type { ProgramKind, ReferralProgramPublic } from '../../schemas/referrals';
import {
  filterEligibleReferralPrograms,
  groupReferralProgramsByKind,
  parseReferralFiltersFromSearchParams,
  type ReferralDirectoryFilters,
  type ReferralMembershipFilter,
  type ReferralWhoFilter,
} from '../../lib/referrals/sort';
import ReferralProgramCard from './ReferralProgramCard';

export type PreviewVisualState = 'loading' | 'empty' | 'error' | 'long' | 'success';

interface ReferralDirectoryProps {
  initialPrograms: ReferralProgramPublic[];
  initialFilters: ReferralDirectoryFilters;
  forcedState?: PreviewVisualState | null;
}

export default function ReferralDirectory({
  initialPrograms,
  initialFilters,
  forcedState = null,
}: ReferralDirectoryProps) {
  const [filters, setFilters] = useState<ReferralDirectoryFilters>(initialFilters);
  const kindSelectId = useId();
  const whoSelectId = useId();
  const membershipSelectId = useId();
  const alertEmailId = useId();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const params = parseReferralFiltersFromSearchParams(url.searchParams);
    setFilters(params);
  }, []);

  const updateFilters = (patch: Partial<ReferralDirectoryFilters>) => {
    const next: ReferralDirectoryFilters = { ...filters, ...patch };
    setFilters(next);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (next.kind === 'all') url.searchParams.delete('kind');
      else url.searchParams.set('kind', next.kind);

      if (next.who === 'all') url.searchParams.delete('who');
      else url.searchParams.set('who', next.who);

      if (next.membership === 'all') url.searchParams.delete('membership');
      else url.searchParams.set('membership', next.membership);

      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const resetFilters = () => {
    updateFilters({ kind: 'all', who: 'all', membership: 'all' });
  };

  const eligibleTotal = useMemo(
    () =>
      filterEligibleReferralPrograms(initialPrograms, {
        kind: 'all',
        who: 'all',
        membership: 'all',
      }).length,
    [initialPrograms],
  );

  const filteredPrograms = useMemo(
    () => filterEligibleReferralPrograms(initialPrograms, filters),
    [initialPrograms, filters],
  );

  const groups = useMemo(() => groupReferralProgramsByKind(filteredPrograms), [filteredPrograms]);

  const hasActiveFilters =
    filters.kind !== 'all' || filters.who !== 'all' || filters.membership !== 'all';

  if (forcedState === 'loading') {
    return (
      <section className="ref-empty-panel" data-state="loading" aria-busy="true">
        <div className="ref-empty-panel__lead">
          <div className="ref-empty-panel__icon" aria-hidden="true">
            <Clock size={22} strokeWidth={1.75} />
          </div>
          <div>
            <h2>Loading verified referral programs</h2>
            <p className="field-hint">
              Fetching currently published programs and their latest terms-check dates.
            </p>
          </div>
        </div>
        <div className="ref-grid">
          <div className="skeleton skeleton-card" style={{ height: '220px' }} />
          <div className="skeleton skeleton-card" style={{ height: '220px' }} />
        </div>
      </section>
    );
  }

  if (forcedState === 'error') {
    return (
      <section className="ref-empty-panel" data-state="error" role="alert">
        <div className="ref-empty-panel__lead">
          <div
            className="ref-empty-panel__icon"
            style={{ backgroundColor: 'var(--negative-tint)', color: 'var(--negative)' }}
            aria-hidden="true"
          >
            <AlertCircle size={22} strokeWidth={1.75} />
          </div>
          <div>
            <h2>Referral directory temporarily unavailable</h2>
            <p className="field-hint">
              Could not load referral terms right now. Reload the page or browse active remote jobs
              while we reconnect.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 'var(--s3)', flexWrap: 'wrap' }}>
          <a href="/referral-programs" className="btn-primary">
            Retry loading
          </a>
          <a href="/jobs" className="btn-quiet-inline">
            Browse vetted jobs
          </a>
        </div>
      </section>
    );
  }

  if (forcedState === 'empty' || eligibleTotal === 0) {
    return (
      <section className="ref-empty-panel" data-state="empty" role="status">
        <div className="ref-empty-panel__lead">
          <div className="ref-empty-panel__icon" aria-hidden="true">
            <BellRing size={22} strokeWidth={1.75} />
          </div>
          <div>
            <h2>Re-verification in progress</h2>
            <p style={{ marginTop: 'var(--s2)', fontSize: 'var(--fs-md)' }}>
              We&apos;re re-verifying every program&apos;s terms. Get alerts when this page goes
              live.
            </p>
            <p className="field-hint" style={{ marginTop: 'var(--s2)' }}>
              56 company referral programs from our November 2026 research stay unpublished until
              each program&apos;s terms, payout text, and public-posting rules are re-checked and
              dated.
            </p>
          </div>
        </div>

        <form className="ref-alert-form" action="/alerts" method="get">
          <input type="hidden" name="topic" value="referral-programs" />
          <div className="ref-alert-form__field">
            <label className="ref-filter-bar__label" htmlFor={alertEmailId}>
              Email for referral launch alert
            </label>
            <input
              id={alertEmailId}
              className="input"
              type="email"
              name="email"
              required
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>
          <button type="submit" className="btn-primary">
            <BellRing size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Get alerts</span>
          </button>
          <a href="/jobs" className="btn-quiet-inline">
            Browse vetted jobs
          </a>
        </form>
      </section>
    );
  }

  return (
    <div
      data-state={forcedState === 'long' ? 'long' : 'success'}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s5)' }}
    >
      <section className="ref-filter-bar" aria-label="Filter referral programs">
        <div className="ref-filter-bar__field">
          <label className="ref-filter-bar__label" htmlFor={kindSelectId}>
            Program kind
          </label>
          <select
            id={kindSelectId}
            className="select"
            value={filters.kind}
            onChange={(e) => updateFilters({ kind: e.target.value as ProgramKind | 'all' })}
          >
            <option value="all">All kinds ({eligibleTotal})</option>
            <option value="worker">Worker referrals</option>
            <option value="client">Client referrals</option>
            <option value="recruiter">Recruiter programs</option>
          </select>
        </div>

        <div className="ref-filter-bar__field">
          <label className="ref-filter-bar__label" htmlFor={whoSelectId}>
            Who can refer
          </label>
          <select
            id={whoSelectId}
            className="select"
            value={filters.who}
            onChange={(e) => updateFilters({ who: e.target.value as ReferralWhoFilter })}
          >
            <option value="all">Anyone or members</option>
            <option value="anyone">Anyone can refer</option>
            <option value="members">Members or approved partners only</option>
          </select>
        </div>

        <div className="ref-filter-bar__field">
          <label className="ref-filter-bar__label" htmlFor={membershipSelectId}>
            Membership required
          </label>
          <select
            id={membershipSelectId}
            className="select"
            value={filters.membership}
            onChange={(e) =>
              updateFilters({ membership: e.target.value as ReferralMembershipFilter })
            }
          >
            <option value="all">Any eligibility</option>
            <option value="not_required">No membership required</option>
            <option value="required">Membership required</option>
          </select>
        </div>

        <button
          type="button"
          className="btn-quiet"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
        >
          <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Reset</span>
        </button>
      </section>

      <div className="ref-filter-bar__meta">
        <span>
          <Filter
            size={14}
            strokeWidth={1.75}
            aria-hidden="true"
            style={{ verticalAlign: 'text-bottom', marginRight: '6px' }}
          />
          Showing <strong className="tabular">{filteredPrograms.length}</strong> of{' '}
          <strong className="tabular">{eligibleTotal}</strong> verified programs · Sorted
          alphabetically within each group
        </span>
      </div>

      {groups.length === 0 ? (
        <section className="ref-empty-panel" role="status">
          <div>
            <h2>No referral programs match those filters</h2>
            <p className="field-hint" style={{ marginTop: 'var(--s2)' }}>
              Try clearing one of the filters above to see all {eligibleTotal} published programs.
            </p>
          </div>
          <div>
            <button type="button" className="btn-primary" onClick={resetFilters}>
              Show all published programs
            </button>
          </div>
        </section>
      ) : (
        groups.map((group) => (
          <section
            key={group.kind}
            className="ref-group"
            aria-labelledby={`ref-group-${group.kind}`}
            data-group-kind={group.kind}
          >
            <header className="ref-group__header">
              <div>
                <h2 id={`ref-group-${group.kind}`} className="ref-group__title">
                  {group.meta.heading}
                </h2>
                <p className="ref-group__desc">{group.meta.description}</p>
              </div>
              <span className="pill-neutral tabular">
                {group.programs.length} {group.programs.length === 1 ? 'program' : 'programs'}
              </span>
            </header>

            <div className="ref-grid">
              {group.programs.map((program) => (
                <ReferralProgramCard key={program.id} program={program} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
