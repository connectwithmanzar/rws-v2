import React from 'react';
import { Download, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';
import type { CalibrationDisagreementItem, CalibrationReport } from '../../schemas/admin';
import { AdminTable, type AdminColumn } from './AdminTable';

export interface CalibrationPanelProps {
  report: CalibrationReport;
  stateOverride?: 'loading' | 'empty' | 'error' | 'long' | 'success';
}

function buildLongStateDisagreement(): CalibrationDisagreementItem {
  return {
    reviewActionId: '99999999-0000-4000-8000-000000000001',
    jobId: '99999999-0000-4000-8000-000000000002',
    jobTitle:
      'Principal Asynchronous Distributed Systems Engineer & Staff Verification Lead (Long Title Stress Check Passing 120 Characters)',
    jobSlug: 'long-title-calibration-stress-check',
    companyName: 'Global Distributed Workforce Verification Systems International Inc.',
    sourceUrl: 'https://example.invalid/jobs/long-calibration-role',
    applyUrl: 'https://example.invalid/apply/long-calibration-role',
    humanAction: 'reject',
    reasonCode: 'low_quality',
    note: 'Reviewer overrode AI legit verdict after confirming compensation disclosure lacked clear hourly bounds and required non-standard onboarding questionnaire.',
    aiVerdict: 'legit',
    aiConfidence: 0.87,
    riskScore: 42,
    actor: 'preview-admin@example.invalid',
    createdAt: '2026-12-11T18:00:00.000Z',
  };
}

export const CalibrationPanel: React.FC<CalibrationPanelProps> = ({ report, stateOverride }) => {
  const effectiveState = stateOverride ?? 'success';
  const agreementPct =
    report.calibration.agreement !== null
      ? `${(report.calibration.agreement * 100).toFixed(1)}%`
      : '—';

  const items =
    effectiveState === 'empty'
      ? []
      : effectiveState === 'long'
        ? [buildLongStateDisagreement(), ...report.disagreements]
        : report.disagreements;

  const columns: AdminColumn<CalibrationDisagreementItem>[] = [
    {
      key: 'role',
      label: 'Role & company',
      render: (item) => (
        <div>
          <div>
            <strong>{item.jobTitle}</strong>
          </div>
          <div className="field-hint">{item.companyName}</div>
          <div
            style={{ marginTop: 'var(--s1)', display: 'flex', gap: 'var(--s3)', flexWrap: 'wrap' }}
          >
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-link-ext"
            >
              Original posting <ExternalLink size={12} aria-hidden="true" />
            </a>
            <a href="/admin?tab=queue" className="admin-link-ext">
              Open queue
            </a>
          </div>
        </div>
      ),
    },
    {
      key: 'human',
      label: 'Human decision',
      render: (item) => (
        <div>
          <span
            className={
              item.humanAction.includes('reject') || item.humanAction.includes('fail')
                ? 'badge badge--neg'
                : 'badge badge--pos'
            }
          >
            {item.humanAction}
          </span>
          {item.reasonCode && <div className="field-hint">Reason: {item.reasonCode}</div>}
          {item.note && <div className="field-hint">{item.note}</div>}
        </div>
      ),
    },
    {
      key: 'ai',
      label: 'AI verdict',
      render: (item) => (
        <div>
          <span className="badge badge--warn">{item.aiVerdict ?? 'none'}</span>
          <div className="field-hint tabular">
            Confidence:{' '}
            {item.aiConfidence !== null ? `${Math.round(item.aiConfidence * 100)}%` : '—'} · Risk:{' '}
            {item.riskScore ?? '—'}
          </div>
        </div>
      ),
    },
    {
      key: 'reviewer',
      label: 'Reviewed',
      render: (item) => (
        <div>
          <div>{item.actor}</div>
          <div className="field-hint tabular">
            {item.createdAt ? item.createdAt.slice(0, 19).replace('T', ' ') + 'Z' : '—'}
          </div>
        </div>
      ),
    },
  ];

  const bannerMessage =
    report.autoApproveEnabled && report.calibrationMet
      ? 'Auto-approve is ON. Eligible low-risk roles on allow-listed sources may auto-approve.'
      : 'Auto-approve is OFF. It can be enabled after 50 reviewed decisions at ≥ 95% agreement.';

  return (
    <div data-testid="calibration-panel">
      <section
        className="cal-banner"
        aria-label="Calibration gate status"
        data-testid="calibration-gate-banner"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--s3)' }}>
          <ShieldAlert size={20} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>{bannerMessage}</strong>
            <div className="field-hint">
              First 100 roles always require human approval. Sources allow_listed toggle stays
              locked until all thresholds pass.
            </div>
          </div>
        </div>
        <a
          href="/api/admin/calibration/disagreements.csv"
          download="rws-calibration-disagreements.csv"
          className="admin-btn admin-btn--quiet"
          data-testid="download-disagreements-csv"
        >
          <Download size={16} strokeWidth={1.75} aria-hidden="true" />
          Download CSV
        </a>
      </section>

      <div className="cal-metrics" style={{ marginTop: 'var(--s5)' }}>
        <div className="cal-metric">
          <span className="cal-metric__label">Reviewed decisions</span>
          <span className="cal-metric__value">
            {effectiveState === 'empty' ? 0 : report.calibration.decisions}
          </span>
          <span className="cal-metric__target">Target: 50+ decisions</span>
        </div>
        <div className="cal-metric">
          <span className="cal-metric__label">AI agreement</span>
          <span className="cal-metric__value">
            {effectiveState === 'empty' ? '—' : agreementPct}
          </span>
          <span className="cal-metric__target">Target: ≥ 95.0%</span>
        </div>
        <div className="cal-metric">
          <span className="cal-metric__label">Human approvals</span>
          <span className="cal-metric__value">
            {effectiveState === 'empty' ? 0 : report.calibration.humanApprovals}
          </span>
          <span className="cal-metric__target">Target: 100+ human approvals</span>
        </div>
        <div className="cal-metric">
          <span className="cal-metric__label">Auto-approve gate</span>
          <span className="cal-metric__value">
            {report.autoApproveEnabled && report.calibrationMet ? 'ON' : 'OFF'}
          </span>
          <span className="cal-metric__target">
            {report.blockingReasons.length} active gate block(s)
          </span>
        </div>
      </div>

      <section style={{ marginTop: 'var(--s6)' }} aria-label="Last 50 AI vs human disagreements">
        <div className="admin-toolbar" style={{ marginBottom: 'var(--s4)' }}>
          <div>
            <h2>Last 50 AI disagreements</h2>
            <p className="field-hint">
              Human decisions where `review_actions.ai_agreed = false` (excluding system actions).
            </p>
          </div>
        </div>

        {effectiveState === 'loading' ? (
          <div className="admin-skeleton-card" data-state="loading" aria-busy="true">
            <div className="admin-skeleton-bar admin-skeleton-bar--title" />
            <div className="admin-skeleton-bar admin-skeleton-bar--meta" />
            <div className="admin-skeleton-bar admin-skeleton-bar--body" />
            <div className="admin-skeleton-bar admin-skeleton-bar--body" />
          </div>
        ) : effectiveState === 'error' ? (
          <div className="admin-empty" data-state="error" role="alert">
            <h3>Could not load calibration disagreements</h3>
            <p className="field-hint" style={{ marginTop: 'var(--s2)' }}>
              Please try reloading the calibration metrics. No raw diagnostics are exposed here.
            </p>
            <div style={{ marginTop: 'var(--s4)' }}>
              <a href="/admin/calibration" className="admin-btn admin-btn--primary">
                <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
                Retry
              </a>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="admin-empty" data-state="empty">
            <h3>No decisions yet</h3>
            <p className="field-hint" style={{ marginTop: 'var(--s2)' }}>
              Disagreements appear here after you review AI-vetted roles in the vetting queue.
            </p>
            <div style={{ marginTop: 'var(--s4)' }}>
              <a href="/admin?tab=queue" className="admin-btn admin-btn--primary">
                Review queue
              </a>
            </div>
          </div>
        ) : (
          <div data-state={effectiveState === 'long' ? 'long' : 'success'}>
            <AdminTable
              caption="Last 50 human vs AI vetting disagreements"
              columns={columns}
              rows={items}
              rowKey={(item) => item.reviewActionId}
            />
          </div>
        )}
      </section>
    </div>
  );
};
