import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Pencil,
  ShieldAlert,
  SkipForward,
  XCircle,
} from 'lucide-react';
import type { AdminJobItem, AdminRoleEditFields } from '../../schemas/admin';
import type { LocationPolicy, PayPeriod, Seniority, WorkType } from '../../schemas/jobs';
import { KeyHint } from './KeyHint';

export interface ReviewCardProps {
  job: AdminJobItem;
  categories: Array<{ slug: string; name: string }>;
  editing: boolean;
  submitting: boolean;
  inlineError: string | null;
  mode: 'queue' | 'spot_check';
  onToggleEdit: () => void;
  onApprove: (edits?: AdminRoleEditFields) => void;
  onSaveEdit: (edits: AdminRoleEditFields) => void;
  onOpenReject: () => void;
  onSkip?: () => void;
}

function formatPayPreview(job: AdminJobItem): { text: string; missingNonFullTime: boolean } {
  if (job.payMin === null && job.payMax === null) {
    const missingNonFullTime = job.workType !== 'full_time';
    return {
      text: missingNonFullTime ? 'Pay missing (required before approval)' : 'Pay not stated',
      missingNonFullTime,
    };
  }
  const curr = job.currency ?? 'USD';
  const period = job.payPeriod ?? 'year';
  if (job.payMin !== null && job.payMax !== null && job.payMax !== job.payMin) {
    return {
      text: `${curr} ${job.payMin.toLocaleString()} – ${job.payMax.toLocaleString()} / ${period}`,
      missingNonFullTime: false,
    };
  }
  const amount = job.payMin ?? job.payMax ?? 0;
  return {
    text: `${curr} ${amount.toLocaleString()} / ${period}`,
    missingNonFullTime: false,
  };
}

function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export const ReviewCard: React.FC<ReviewCardProps> = ({
  job,
  categories,
  editing,
  submitting,
  inlineError,
  mode,
  onToggleEdit,
  onApprove,
  onSaveEdit,
  onOpenReject,
  onSkip,
}) => {
  const [summary, setSummary] = useState(job.summary ?? '');
  const [title, setTitle] = useState(job.title);
  const [workType, setWorkType] = useState<WorkType>(job.workType);
  const [seniority, setSeniority] = useState<string>(job.seniority ?? '');
  const [categorySlug, setCategorySlug] = useState<string>(job.categorySlug ?? '');
  const [payMin, setPayMin] = useState<string>(job.payMin !== null ? String(job.payMin) : '');
  const [payMax, setPayMax] = useState<string>(job.payMax !== null ? String(job.payMax) : '');
  const [currency, setCurrency] = useState<string>(job.currency ?? 'USD');
  const [payPeriod, setPayPeriod] = useState<string>(job.payPeriod ?? 'year');
  const [hoursMin, setHoursMin] = useState<string>(
    job.hoursMin !== null ? String(job.hoursMin) : '',
  );
  const [hoursMax, setHoursMax] = useState<string>(
    job.hoursMax !== null ? String(job.hoursMax) : '',
  );
  const [locationPolicy, setLocationPolicy] = useState<LocationPolicy>(job.locationPolicy);
  const [countriesText, setCountriesText] = useState<string>(job.allowedCountries.join(', '));
  const [skillsText, setSkillsText] = useState<string>(job.skills.join(', '));

  useEffect(() => {
    setSummary(job.summary ?? '');
    setTitle(job.title);
    setWorkType(job.workType);
    setSeniority(job.seniority ?? '');
    setCategorySlug(job.categorySlug ?? '');
    setPayMin(job.payMin !== null ? String(job.payMin) : '');
    setPayMax(job.payMax !== null ? String(job.payMax) : '');
    setCurrency(job.currency ?? 'USD');
    setPayPeriod(job.payPeriod ?? 'year');
    setHoursMin(job.hoursMin !== null ? String(job.hoursMin) : '');
    setHoursMax(job.hoursMax !== null ? String(job.hoursMax) : '');
    setLocationPolicy(job.locationPolicy);
    setCountriesText(job.allowedCountries.join(', '));
    setSkillsText(job.skills.join(', '));
  }, [job]);

  const payInfo = formatPayPreview(job);
  const riskClass =
    job.riskBand === 'high'
      ? 'admin-badge--negative'
      : job.riskBand === 'medium'
        ? 'admin-badge--warning'
        : 'admin-badge--positive';

  function buildEdits(): AdminRoleEditFields {
    const parsedPayMin = payMin.trim() ? Number(payMin) : null;
    const parsedPayMax = payMax.trim() ? Number(payMax) : null;
    const hasAnyPay = parsedPayMin !== null || parsedPayMax !== null;
    const parsedHoursMin = hoursMin.trim() ? Number(hoursMin) : null;
    const parsedHoursMax = hoursMax.trim() ? Number(hoursMax) : null;
    const parsedCountries = countriesText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-Z]{2}$/.test(s));
    const parsedSkills = skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      title: title.trim(),
      summary: summary.trim() || null,
      workType,
      seniority: (seniority || null) as Seniority | null,
      categorySlug: categorySlug || null,
      skills: parsedSkills,
      hoursMin: parsedHoursMin,
      hoursMax: parsedHoursMax,
      locationPolicy,
      allowedCountries: parsedCountries,
      payMin: parsedPayMin,
      payMax: parsedPayMax,
      currency: hasAnyPay ? currency.trim().toUpperCase() || 'USD' : null,
      payPeriod: hasAnyPay ? ((payPeriod || 'year') as PayPeriod) : null,
    };
  }

  return (
    <article className="review-card" data-testid={`review-card-${job.id}`}>
      <div className="review-card__top">
        <div className="review-card__heading">
          <h3 className="review-card__title">{job.title}</h3>
          <div className="review-card__company-row">
            <span className="review-card__company-name" title={job.companyName}>
              {job.companyName}
            </span>
            <span className="admin-badge">Tier {job.companyTier}</span>
            {job.companyDomain && <span>{job.companyDomain}</span>}
            <span>·</span>
            <span>Source: {job.sourceName}</span>
          </div>
          <div className="review-card__links">
            <a href={job.sourceUrl} target="_blank" rel="noopener noreferrer">
              Original posting <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
            <a href={job.applyUrl} target="_blank" rel="noopener noreferrer">
              Apply URL <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="review-card__badges">
          <span className={`admin-badge ${riskClass}`}>
            Risk {job.riskScore ?? '—'} ({job.riskBand ?? 'unscored'})
          </span>
          <span
            className={`admin-badge ${
              payInfo.missingNonFullTime ? 'admin-badge--warning' : 'admin-badge--positive'
            }`}
          >
            {payInfo.text}
          </span>
          <span className="admin-badge">{job.workType.replace('_', ' ')}</span>
          <span className="admin-badge">Link: {job.linkStatus}</span>
        </div>
      </div>

      {inlineError && (
        <div className="admin-inline-error" role="alert">
          {inlineError}
        </div>
      )}

      {job.companyEvidence.length > 0 && (
        <details>
          <summary className="field-label">
            Company verification evidence ({job.companyEvidence.length})
          </summary>
          <ul className="review-quote-list">
            {job.companyEvidence.map((ev, i) => (
              <li key={`${ev.kind}-${i}`}>
                {ev.kind} ({ev.checked_at}): {ev.note ?? ev.url ?? 'verified'}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="review-card__grid">
        <div className="review-panel">
          <span className="review-panel__label">AI verdict &amp; evidence quotes</span>
          <div className="review-flag-list">
            <span
              className={`admin-badge ${
                job.aiVerdict === 'legit'
                  ? 'admin-badge--positive'
                  : job.aiVerdict === 'suspicious'
                    ? 'admin-badge--negative'
                    : 'admin-badge--warning'
              }`}
            >
              AI: {job.aiVerdict ?? 'not run'} (
              {job.aiConfidence !== null ? `${Math.round(job.aiConfidence * 100)}%` : '—'})
            </span>
            {job.aiFlags.map((flag) => (
              <span key={flag} className="admin-badge">
                {flag}
              </span>
            ))}
          </div>
          {job.evidenceQuotes.length > 0 ? (
            <ul className="review-quote-list">
              {job.evidenceQuotes.map((q, idx) => (
                <li key={idx}>“{q}”</li>
              ))}
            </ul>
          ) : (
            <p className="field-hint">No AI evidence quotes recorded.</p>
          )}
        </div>

        <div className="review-panel">
          <span className="review-panel__label">Stage 1 rules &amp; extracted facts</span>
          <div className="review-flag-list">
            {job.rulesFlags.length === 0 && job.riskFlags.length === 0 ? (
              <span className="admin-badge admin-badge--positive">No risk flags</span>
            ) : (
              Array.from(new Set([...job.rulesFlags, ...job.riskFlags])).map((flag) => (
                <span key={flag} className="admin-badge admin-badge--warning">
                  {flag}
                </span>
              ))
            )}
          </div>
          <p className="field-hint">
            Location: {job.locationPolicy}
            {job.allowedCountries.length > 0 ? ` (${job.allowedCountries.join(', ')})` : ''}
            {job.hoursMin !== null || job.hoursMax !== null
              ? ` · Hours: ${job.hoursMin ?? '?'}–${job.hoursMax ?? '?'}h/wk`
              : ''}
            {job.seniority ? ` · Level: ${job.seniority}` : ''}
          </p>
          {job.skills.length > 0 && (
            <div className="review-flag-list">
              {job.skills.map((skill) => (
                <span key={skill} className="admin-badge">
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="review-panel">
        <span className="review-panel__label">Our summary (never copied from posting)</span>
        <p className="review-summary">{job.summary ?? 'No summary yet — press E to write one.'}</p>
      </div>

      {editing && (
        <form
          className="admin-form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            onSaveEdit(buildEdits());
          }}
        >
          <div className="field admin-form-grid--full">
            <label className="field-label" htmlFor={`edit-title-${job.id}`}>
              Role title
            </label>
            <input
              id={`edit-title-${job.id}`}
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="field admin-form-grid--full">
            <label className="field-label" htmlFor={`edit-summary-${job.id}`}>
              Our summary ({countWords(summary)} words · {summary.length}/600 chars)
            </label>
            <textarea
              id={`edit-summary-${job.id}`}
              className="textarea"
              rows={3}
              maxLength={600}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-wt-${job.id}`}>
              Work type
            </label>
            <select
              id={`edit-wt-${job.id}`}
              className="select"
              value={workType}
              onChange={(e) => setWorkType(e.target.value as WorkType)}
            >
              <option value="full_time">Full-time</option>
              <option value="part_time">Part-time</option>
              <option value="freelance">Freelance</option>
              <option value="ai_training">AI training</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-cat-${job.id}`}>
              Category
            </label>
            <select
              id={`edit-cat-${job.id}`}
              className="select"
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value)}
            >
              <option value="">Uncategorized</option>
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-pay-min-${job.id}`}>
              Pay min
            </label>
            <input
              id={`edit-pay-min-${job.id}`}
              className="input tabular"
              type="number"
              min="0"
              value={payMin}
              onChange={(e) => setPayMin(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-pay-max-${job.id}`}>
              Pay max
            </label>
            <input
              id={`edit-pay-max-${job.id}`}
              className="input tabular"
              type="number"
              min="0"
              value={payMax}
              onChange={(e) => setPayMax(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-curr-${job.id}`}>
              Currency (ISO-3)
            </label>
            <input
              id={`edit-curr-${job.id}`}
              className="input"
              maxLength={3}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-period-${job.id}`}>
              Pay period
            </label>
            <select
              id={`edit-period-${job.id}`}
              className="select"
              value={payPeriod}
              onChange={(e) => setPayPeriod(e.target.value)}
            >
              <option value="hour">hour</option>
              <option value="task">task</option>
              <option value="day">day</option>
              <option value="week">week</option>
              <option value="month">month</option>
              <option value="year">year</option>
              <option value="project">project</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-hours-min-${job.id}`}>
              Hours min / wk
            </label>
            <input
              id={`edit-hours-min-${job.id}`}
              className="input tabular"
              type="number"
              min="0"
              max="80"
              value={hoursMin}
              onChange={(e) => setHoursMin(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-hours-max-${job.id}`}>
              Hours max / wk
            </label>
            <input
              id={`edit-hours-max-${job.id}`}
              className="input tabular"
              type="number"
              min="0"
              max="80"
              value={hoursMax}
              onChange={(e) => setHoursMax(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-loc-${job.id}`}>
              Location policy
            </label>
            <select
              id={`edit-loc-${job.id}`}
              className="select"
              value={locationPolicy}
              onChange={(e) => setLocationPolicy(e.target.value as LocationPolicy)}
            >
              <option value="anywhere">Anywhere</option>
              <option value="countries">Specific countries</option>
              <option value="regions">Regions</option>
              <option value="timezones">Timezones</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-countries-${job.id}`}>
              Countries (ISO-2, comma-separated)
            </label>
            <input
              id={`edit-countries-${job.id}`}
              className="input"
              placeholder="US, CA, GB"
              value={countriesText}
              onChange={(e) => setCountriesText(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-sen-${job.id}`}>
              Seniority
            </label>
            <select
              id={`edit-sen-${job.id}`}
              className="select"
              value={seniority}
              onChange={(e) => setSeniority(e.target.value)}
            >
              <option value="">Unspecified</option>
              <option value="entry">Entry</option>
              <option value="mid">Mid</option>
              <option value="senior">Senior</option>
              <option value="lead">Lead</option>
              <option value="any">Any</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor={`edit-skills-${job.id}`}>
              Skills (comma-separated)
            </label>
            <input
              id={`edit-skills-${job.id}`}
              className="input"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
            />
          </div>

          <div className="review-card__actions admin-form-grid--full">
            <button type="submit" className="admin-btn admin-btn--quiet" disabled={submitting}>
              Save edits
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              disabled={submitting}
              onClick={() => onApprove(buildEdits())}
            >
              Save &amp; Approve
            </button>
          </div>
        </form>
      )}

      <div className="review-card__actions">
        <button
          type="button"
          className="admin-btn admin-btn--primary"
          disabled={submitting}
          onClick={() => onApprove(editing ? buildEdits() : undefined)}
        >
          <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
          <span>{mode === 'spot_check' ? 'Spot-check OK' : 'Approve'}</span>
          {mode === 'queue' && <KeyHint shortcut="A" />}
        </button>

        {mode === 'queue' && (
          <button
            type="button"
            className="admin-btn admin-btn--quiet"
            disabled={submitting}
            onClick={onToggleEdit}
          >
            <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>{editing ? 'Close edit' : 'Edit'}</span>
            <KeyHint shortcut="E" />
          </button>
        )}

        <button
          type="button"
          className="admin-btn admin-btn--danger"
          disabled={submitting}
          onClick={onOpenReject}
        >
          {mode === 'spot_check' ? (
            <ShieldAlert size={18} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <XCircle size={18} strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{mode === 'spot_check' ? 'Spot-check Fail' : 'Reject'}</span>
          {mode === 'queue' && <KeyHint shortcut="R" />}
        </button>

        {mode === 'queue' && onSkip && (
          <button
            type="button"
            className="admin-btn admin-btn--quiet"
            disabled={submitting}
            onClick={onSkip}
          >
            <SkipForward size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Skip</span>
            <KeyHint shortcut="S" />
          </button>
        )}
      </div>
    </article>
  );
};
