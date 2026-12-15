import React, { useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { COUNTRY_OPTIONS, WORK_TYPE_LABELS } from '../../lib/jobs/filters';
import type { CategoryPublic, JobFilters, PayPeriod, WorkType } from '../../schemas/jobs';

export interface FilterPanelProps {
  filters: JobFilters;
  categories: CategoryPublic[];
  onChange: (next: Partial<JobFilters>) => void;
  onClear: () => void;
}

const WORK_TYPES: WorkType[] = ['full_time', 'part_time', 'freelance', 'ai_training'];
const PAY_PERIOD_CHOICES: Array<{ value: PayPeriod; label: string }> = [
  { value: 'year', label: 'Per year' },
  { value: 'month', label: 'Per month' },
  { value: 'week', label: 'Per week' },
  { value: 'day', label: 'Per day' },
  { value: 'hour', label: 'Per hour' },
];

export const FilterPanel: React.FC<FilterPanelProps> = ({
  filters,
  categories,
  onChange,
  onClear,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeWorkTypes =
    filters.workTypes && filters.workTypes.length > 0
      ? filters.workTypes
      : filters.workType
        ? [filters.workType]
        : [];

  const toggleWorkType = (wt: WorkType) => {
    const exists = activeWorkTypes.includes(wt);
    const nextList = exists
      ? activeWorkTypes.filter((item) => item !== wt)
      : [...activeWorkTypes, wt];
    onChange({
      workTypes: nextList.length > 0 ? nextList : undefined,
      workType: nextList.length === 1 ? nextList[0] : undefined,
      page: 1,
    });
  };

  return (
    <aside aria-label="Filter vetted roles">
      <button
        type="button"
        className="jobs-btn filters-mobile-toggle"
        aria-expanded={mobileOpen}
        aria-controls="jobs-filters-body"
        onClick={() => setMobileOpen((prev) => !prev)}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--s2)' }}>
          <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
          Filters
        </span>
        {mobileOpen ? (
          <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>

      <div
        id="jobs-filters-body"
        className={mobileOpen ? 'filters-panel' : 'filters-panel is-collapsed-mobile'}
      >
        <div className="filters-panel__head">
          <h2 className="filters-panel__title">Filters</h2>
          <button
            type="button"
            className="filters-clear-link"
            onClick={onClear}
            data-testid="filters-clear-btn"
          >
            Clear filters
          </button>
        </div>

        <fieldset className="filters-group">
          <legend className="filters-group__legend">Work type</legend>
          <div className="filters-pills">
            {WORK_TYPES.map((wt) => {
              const pressed = activeWorkTypes.includes(wt);
              return (
                <button
                  key={wt}
                  type="button"
                  className="pill"
                  aria-pressed={pressed}
                  onClick={() => toggleWorkType(wt)}
                >
                  {WORK_TYPE_LABELS[wt]}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="field">
          <label className="field-label" htmlFor="filter-category">
            Category
          </label>
          <select
            id="filter-category"
            className="select"
            value={filters.category ?? ''}
            onChange={(e) =>
              onChange({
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

        <div className="field">
          <label className="field-label" htmlFor="filter-country">
            I can work from
          </label>
          <select
            id="filter-country"
            className="select"
            value={filters.country ?? ''}
            onChange={(e) =>
              onChange({
                country: e.target.value || undefined,
                page: 1,
              })
            }
          >
            <option value="">Anywhere / any country</option>
            {COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <span className="field-label">Minimum pay (USD equiv.)</span>
          <div className="filters-pay-row">
            <div>
              <label className="sr-only" htmlFor="filter-pay-min">
                Minimum pay amount
              </label>
              <input
                id="filter-pay-min"
                type="number"
                min={0}
                step={5}
                className="input"
                placeholder="e.g. 50000"
                value={filters.payMin ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  const num = val ? Number(val) : undefined;
                  onChange({
                    payMin: num && Number.isFinite(num) && num > 0 ? num : undefined,
                    payPeriod:
                      num && Number.isFinite(num) && num > 0
                        ? (filters.payPeriod ?? 'year')
                        : undefined,
                    page: 1,
                  });
                }}
              />
            </div>
            <div>
              <label className="sr-only" htmlFor="filter-pay-period">
                Pay period
              </label>
              <select
                id="filter-pay-period"
                className="select"
                value={filters.payPeriod ?? 'year'}
                onChange={(e) =>
                  onChange({
                    payPeriod: (e.target.value as PayPeriod) || 'year',
                    page: 1,
                  })
                }
              >
                {PAY_PERIOD_CHOICES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="filter-posted">
            Posted within
          </label>
          <select
            id="filter-posted"
            className="select"
            value={filters.postedDays ? String(filters.postedDays) : ''}
            onChange={(e) => {
              const num = Number(e.target.value);
              onChange({
                postedDays: num === 7 || num === 14 || num === 30 ? num : undefined,
                page: 1,
              });
            }}
          >
            <option value="">Any time</option>
            <option value="7">Last 7 days</option>
            <option value="14">Last 14 days</option>
            <option value="30">Last 30 days</option>
          </select>
        </div>

        <label className="check-row" htmlFor="filter-pay-stated">
          <input
            id="filter-pay-stated"
            type="checkbox"
            className="check-input"
            checked={filters.payStated === true}
            onChange={(e) =>
              onChange({
                payStated: e.target.checked ? true : undefined,
                page: 1,
              })
            }
          />
          <span>Pay stated only</span>
        </label>
      </div>
    </aside>
  );
};
