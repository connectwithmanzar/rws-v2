import React from 'react';
import { ExternalLink, Eye } from 'lucide-react';
import {
  WORK_TYPE_LABELS,
  formatHoursLabel,
  formatLocationRule,
  formatRelativeAge,
} from '../../lib/jobs/filters';
import type { JobPublic } from '../../schemas/jobs';
import { CheckedTick } from './CheckedTick';
import { CompanyMark } from './CompanyMark';
import { PayFigure } from './PayFigure';

export interface JobCardProps {
  job: JobPublic;
  selected?: boolean;
  onSelectPreview?: (job: JobPublic) => void;
  matchBadge?: string | null;
  matchReason?: string | null;
}

export const JobCard: React.FC<JobCardProps> = ({
  job,
  selected = false,
  onSelectPreview,
  matchBadge,
  matchReason,
}) => {
  const workLabel = WORK_TYPE_LABELS[job.workType];
  const locationLabel = formatLocationRule(job);
  const hoursLabel = formatHoursLabel(job);
  const ageLabel = formatRelativeAge(job.postedAt ?? job.approvedAt);
  const sourceLabel = job.sourceAttribution ?? `Found on ${job.sourceName}`;

  return (
    <article className={selected ? 'job-card is-selected' : 'job-card'} data-job-id={job.id}>
      <CompanyMark companyName={job.companyName} />

      <div className="job-card__main">
        <h3 className="job-card__title">
          <a href={`/jobs/${job.slug}`} className="job-card__title-link hit-target">
            {job.title}
          </a>
        </h3>

        <div className="job-card__meta-line">
          <span className="job-card__company" title={job.companyName}>
            <a
              href={`/companies/${job.companySlug}`}
              className="job-card__company-link hit-target"
              style={{ color: 'inherit', textDecoration: 'none' }}
            >
              {job.companyName}
            </a>
          </span>
          <span aria-hidden="true">·</span>
          <span>Tier {job.companyTier}</span>
          <span aria-hidden="true">·</span>
          <span>{workLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{locationLabel}</span>
          {hoursLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular">{hoursLabel}</span>
            </>
          )}
        </div>

        {job.summary && <p className="job-card__summary">{job.summary}</p>}
        {matchReason && (
          <p className="field-hint" style={{ color: 'var(--positive)', fontWeight: 600 }}>
            {matchReason}
          </p>
        )}

        <div className="job-card__tags">
          {matchBadge && <span className="checked-tick">{matchBadge}</span>}
          {job.categoryName && <span className="job-tag">{job.categoryName}</span>}
          {job.skills.map((skill) => (
            <span key={skill} className="job-tag">
              {skill}
            </span>
          ))}
        </div>

        <div className="job-card__foot">
          <div className="job-card__source-meta">
            <CheckedTick />
            <span className="tabular">{ageLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{sourceLabel}</span>
          </div>

          <div className="job-card__actions">
            {onSelectPreview && (
              <button
                type="button"
                className="jobs-btn jobs-btn--quiet desktop-preview-btn"
                onClick={() => onSelectPreview(job)}
                aria-pressed={selected}
              >
                <Eye size={15} strokeWidth={1.75} aria-hidden="true" />
                Preview
              </button>
            )}
            <a
              href={`/go/${job.id}`}
              className="jobs-btn jobs-btn--quiet"
              target="_blank"
              rel="noopener noreferrer"
            >
              Apply
              <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      <div className="job-card__pay-col">
        <PayFigure job={job} />
      </div>
    </article>
  );
};
