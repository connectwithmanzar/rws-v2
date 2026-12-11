import { useCallback, useState } from 'react';
import type { ReportReason } from '../schemas/public-actions';
import { TurnstileField } from './TurnstileField';

export interface ReportFormProps {
  initialJobId?: string;
  initialJobTitle?: string | null;
  initialCompanyName?: string | null;
  turnstileSiteKey: string;
  turnstileIsTest: boolean;
  stateOverride?: 'loading' | 'empty' | 'error' | 'long' | 'success' | null;
}

const REASON_OPTIONS: ReadonlyArray<{ value: ReportReason; label: string }> = [
  { value: 'scam', label: 'Suspected scam or deceptive posting' },
  { value: 'asks_money', label: 'Asks candidate for money, fee, or deposit' },
  { value: 'expired', label: 'Listing is closed, filled, or link is dead' },
  { value: 'wrong_pay', label: 'Pay range or currency is misleading' },
  { value: 'not_remote', label: 'Not genuinely remote or requires relocation' },
  { value: 'other', label: 'Other accuracy or safety issue' },
];

export function ReportForm({
  initialJobId = '',
  initialJobTitle = null,
  initialCompanyName = null,
  turnstileSiteKey,
  turnstileIsTest,
  stateOverride = null,
}: ReportFormProps) {
  const [jobId, setJobId] = useState(stateOverride === 'empty' ? '' : initialJobId);
  const [reason, setReason] = useState<ReportReason>('expired');
  const [details, setDetails] = useState(
    stateOverride === 'long'
      ? 'This listing states a remote hourly range, but the linked application form requires an unpaid software assessment and asks candidates to install proprietary monitoring software on a personal workstation before any interview.'
      : '',
  );
  const [turnstileToken, setTurnstileToken] = useState(
    turnstileIsTest ? 'preview-test-turnstile-ok' : '',
  );
  const [submitting, setSubmitting] = useState(stateOverride === 'loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(
    stateOverride === 'error'
      ? 'Could not submit your report right now. Please check the fields and try again.'
      : null,
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(
    stateOverride === 'success' ? 'Thank you. Your report has been logged for human review.' : null,
  );

  const handleTokenChange = useCallback((tok: string) => {
    setTurnstileToken(tok);
  }, []);

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/report', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          jobId: jobId.trim(),
          reason,
          details: details.trim() || undefined,
          turnstileToken,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; message?: string };
      if (!res.ok || !json.ok) {
        setErrorMsg(
          json.error ?? 'Could not submit report. Please verify the listing ID and try again.',
        );
        setSubmitting(false);
        return;
      }
      setSuccessMsg(json.message ?? 'Thank you. Your report has been logged for human review.');
      setSubmitting(false);
    } catch {
      setErrorMsg('Network issue submitting your report. Your input has been kept — please retry.');
      setSubmitting(false);
    }
  };

  if (stateOverride === 'loading' || submitting) {
    return (
      <div className="surface-card report-form" data-state="loading" aria-busy="true">
        <p className="field-hint">Submitting report for moderation review…</p>
        <div style={{ height: '48px', background: 'var(--bg-sunken)', borderRadius: 'var(--r)' }} />
        <div style={{ height: '48px', background: 'var(--bg-sunken)', borderRadius: 'var(--r)' }} />
        <div
          style={{ height: '108px', background: 'var(--bg-sunken)', borderRadius: 'var(--r)' }}
        />
      </div>
    );
  }

  return (
    <div
      className="surface-card report-form"
      data-state={stateOverride ?? (successMsg ? 'success' : errorMsg ? 'error' : 'ready')}
    >
      {initialJobTitle && (
        <div
          style={{
            padding: 'var(--s3) var(--s4)',
            backgroundColor: 'var(--bg-canvas)',
            border: 'var(--bw) solid var(--border-subtle)',
            borderRadius: 'var(--r)',
          }}
        >
          <span className="field-hint">Reporting listing</span>
          <p style={{ fontWeight: 700, marginTop: 'var(--s1)' }}>
            {initialJobTitle}
            {initialCompanyName ? ` — ${initialCompanyName}` : ''}
          </p>
        </div>
      )}

      {stateOverride === 'empty' && !initialJobId && (
        <div
          style={{
            padding: 'var(--s3) var(--s4)',
            backgroundColor: 'var(--bg-canvas)',
            border: 'var(--bw) solid var(--border-subtle)',
            borderRadius: 'var(--r)',
          }}
          data-state="empty"
        >
          <p style={{ fontWeight: 700 }}>No listing pre-selected</p>
          <p className="field-hint" style={{ marginTop: 'var(--s1)' }}>
            Open any role page and click &ldquo;Report an issue&rdquo; to prefill its ID, or paste
            the role UUID below.
          </p>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          style={{
            padding: 'var(--s4)',
            backgroundColor: 'var(--positive-tint)',
            border: 'var(--bw) solid var(--positive)',
            borderRadius: 'var(--r)',
            color: 'var(--text-primary)',
          }}
        >
          <p style={{ fontWeight: 700 }}>{successMsg}</p>
          <p className="field-hint" style={{ marginTop: 'var(--s1)' }}>
            Two distinct reports automatically pause a listing for human inspection.
          </p>
          <div style={{ marginTop: 'var(--s3)' }}>
            <a href="/jobs" className="btn-quiet-inline">
              Return to vetted roles
            </a>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: 'var(--s3) var(--s4)',
            backgroundColor: 'var(--negative-tint)',
            border: 'var(--bw) solid var(--negative)',
            borderRadius: 'var(--r)',
            color: 'var(--negative)',
            fontWeight: 600,
            fontSize: 'var(--fs-sm)',
          }}
        >
          {errorMsg}
        </div>
      )}

      {!successMsg && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s4)' }}
        >
          <div className="field">
            <label htmlFor="report-job-id" className="field-label">
              Listing ID (UUID)
            </label>
            <input
              id="report-job-id"
              name="jobId"
              type="text"
              required
              className="input tabular"
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              placeholder="e.g. 70000000-0000-4000-8000-000000000001"
            />
          </div>

          <div className="field">
            <label htmlFor="report-reason" className="field-label">
              Reason
            </label>
            <select
              id="report-reason"
              name="reason"
              className="select"
              value={reason}
              onChange={(e) => setReason(e.target.value as ReportReason)}
            >
              {REASON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="report-details" className="field-label">
              Additional details (optional)
            </label>
            <textarea
              id="report-details"
              name="details"
              rows={4}
              maxLength={1000}
              className="textarea"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share what happened (e.g. broken link URL, fee requested, or wrong country restriction)."
            />
          </div>

          <TurnstileField
            siteKey={turnstileSiteKey}
            isTestMode={turnstileIsTest}
            onTokenChange={handleTokenChange}
          />

          <button type="submit" className="btn-primary-full" disabled={submitting}>
            Submit listing report
          </button>
        </form>
      )}
    </div>
  );
}
